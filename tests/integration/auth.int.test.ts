import { readFile } from 'node:fs/promises';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDb, schema } from '../../src/lib/server/db/index.ts';
import { getAuth } from '../../src/lib/server/auth.ts';
import { hashIp } from '../../src/lib/server/audit.ts';
import { POST } from '../../src/routes/api/test/login/+server.ts';

type CookieSet = { name: string; value: string; opts: Record<string, unknown> };

function call(body: unknown) {
	const set: CookieSet[] = [];
	const event = {
		request: new Request('http://127.0.0.1/api/test/login', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		}),
		cookies: {
			set: (name: string, value: string, opts: Record<string, unknown>) =>
				set.push({ name, value, opts })
		}
	};
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return { set, run: () => (POST as any)(event) as Promise<Response> };
}

async function status(p: Promise<Response>): Promise<number> {
	try {
		return (await p).status;
	} catch (e) {
		return (e as { status?: number }).status ?? 500;
	}
}

const saved = { ...process.env };

beforeEach(async () => {
	process.env = { ...saved, DATABASE_URL: 'pglite:memory', TEST_AUTH: '1' };
	delete process.env.ORIGIN;
	await resetDb();
});

afterAll(async () => {
	process.env = saved;
	await resetDb();
});

describe('POST /api/test/login', () => {
	it('creates a session that Better Auth accepts', async () => {
		const { set, run } = call({ email: 'a@test.invalid', name: 'Ana', handle: 'ana_cubes' });
		const res = await run();
		expect(res.status).toBe(200);
		const { userId } = await res.json();
		expect(set).toHaveLength(1);
		expect(set[0].opts.httpOnly).toBe(true);

		const auth = (await getAuth())!;
		const headers = new Headers({
			cookie: `${set[0].name}=${encodeURIComponent(set[0].value)}`
		});
		const session = await auth.api.getSession({ headers });
		expect(session?.user.id).toBe(userId);
		expect(session?.user.email).toBe('a@test.invalid');
	});

	it('reuses the user for the same email', async () => {
		const a = await (await call({ email: 'b@test.invalid', name: 'B' }).run()).json();
		const b = await (await call({ email: 'b@test.invalid', name: 'B' }).run()).json();
		expect(a.userId).toBe(b.userId);
	});

	it('rejects a forged cookie', async () => {
		const { set, run } = call({ email: 'c@test.invalid', name: 'C' });
		await run();
		const auth = (await getAuth())!;
		const forged = set[0].value.replace(/\.[^.]+$/, '.AAAA');
		const session = await auth.api.getSession({
			headers: new Headers({ cookie: `${set[0].name}=${encodeURIComponent(forged)}` })
		});
		expect(session).toBeNull();
	});

	it('validates the body', async () => {
		expect(await status(call({ email: 'nope', name: '' }).run())).toBe(400);
		expect(
			await status(call({ email: 'd@test.invalid', name: 'D', handle: 'Bad Handle' }).run())
		).toBe(400);
	});

	it('is 404 without TEST_AUTH', async () => {
		delete process.env.TEST_AUTH;
		expect(await status(call({ email: 'e@test.invalid', name: 'E' }).run())).toBe(404);
	});

	it('is 404 on a non-PGlite database', async () => {
		process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none';
		expect(await status(call({ email: 'f@test.invalid', name: 'F' }).run())).toBe(404);
	});
});

describe('session IP', () => {
	const RAW = '203.0.113.9';

	async function storedIp(token: string) {
		const db = (await getDb())!;
		const [row] = await db.select().from(schema.session).where(eq(schema.session.token, token));
		return row.ipAddress;
	}

	it('is stored as a hash, never raw, also after a session refresh', async () => {
		const { set, run } = call({ email: 'ip@test.invalid', name: 'Ip' });
		const { userId } = await (await run()).json();
		const auth = (await getAuth())!;
		const db = (await getDb())!;
		const ctx = await auth.$context;
		const created = await ctx.internalAdapter.createSession(userId, false, { ipAddress: RAW });
		expect(await storedIp(created.token)).toBe(hashIp(RAW));
		expect(await storedIp(created.token)).not.toContain(RAW);

		// The cookie's session, close to expiry, refreshes on the next read.
		const token = set[0].value.split('.')[0];
		expect(await storedIp(token)).toBeNull();
		const soon = new Date(Date.now() + 60_000);
		await db
			.update(schema.session)
			.set({ expiresAt: soon, ipAddress: hashIp(RAW) })
			.where(eq(schema.session.token, token));
		await auth.api.getSession({
			headers: new Headers({
				cookie: `${set[0].name}=${encodeURIComponent(set[0].value)}`,
				'cf-connecting-ip': '198.51.100.4'
			})
		});
		const [row] = await db.select().from(schema.session).where(eq(schema.session.token, token));
		expect(row.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
		expect(row.ipAddress).toBe(hashIp(RAW));
	});

	it('does not weaken rate limiting, which is still per client IP', async () => {
		const auth = (await getAuth())!;
		const hit = async (ip: string) =>
			(
				await auth.handler(
					new Request('http://127.0.0.1/api/auth/ok', { headers: { 'cf-connecting-ip': ip } })
				)
			).status;
		for (let i = 0; i < 10; i++) expect(await hit('198.51.100.20')).toBe(200);
		expect(await hit('198.51.100.20')).toBe(429);
		expect(await hit('198.51.100.21')).toBe(200);
	});

	it('migration 0006 clears raw addresses stored earlier', async () => {
		const { userId } = await (await call({ email: 'm@test.invalid', name: 'M' }).run()).json();
		const db = (await getDb())!;
		await db.insert(schema.session).values({
			id: 'raw',
			token: 'raw',
			userId,
			expiresAt: new Date(Date.now() + 60_000),
			ipAddress: RAW,
			userAgent: 'UA'
		});
		await db.execute(sql.raw(await readFile('drizzle/0006_clear_raw_session_ips.sql', 'utf8')));
		const [row] = await db.select().from(schema.session).where(eq(schema.session.id, 'raw'));
		expect(row).toMatchObject({ ipAddress: null, userAgent: 'UA' });
	});
});

describe('getAuth', () => {
	it('is null without a database', async () => {
		delete process.env.DATABASE_URL;
		expect(await getAuth()).toBeNull();
	});
});
