import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { POST as syncPOST } from '../../src/routes/api/solves/sync/+server.ts';
import { POST as deletePOST } from '../../src/routes/api/solves/delete/+server.ts';
import { GET as pullGET } from '../../src/routes/api/solves/+server.ts';
import { MAX_PER_HOUR } from '../../src/lib/server/solves.ts';
import { event, freshDb, jsonRequest, login, restoreEnv, solve, type Login } from './helpers.ts';

let db: Db;
let me: Login;

beforeEach(async () => {
	db = await freshDb();
	me = await login({ email: 'sync@test.invalid', handle: 'syncer' });
});

afterAll(restoreEnv);

async function sync(body: unknown, who: Login | null = me) {
	const res = (await syncPOST(
		event(jsonRequest('http://x/api/solves/sync', body), who?.locals) as never
	)) as Response;
	return { status: res.status, body: await res.json() };
}

async function pull(query: string, who: Login = me) {
	const res = (await pullGET(
		event(new Request(`http://x/api/solves?${query}`), who.locals) as never
	)) as Response;
	return { status: res.status, body: await res.json() };
}

const pbs = (userId: string, eventId = '333') =>
	db
		.select()
		.from(schema.personalBests)
		.where(and(eq(schema.personalBests.userId, userId), eq(schema.personalBests.eventId, eventId)));

describe('POST /api/solves/sync', () => {
	it('needs a logged-in onboarded member', async () => {
		expect((await sync({ solves: [solve()] }, null)).status).toBe(401);
		const noProfile = await login({ email: 'np@test.invalid' });
		expect((await sync({ solves: [solve()] }, noProfile)).status).toBe(403);
	});

	it('dedupes by clientId: the same batch twice is all duplicates', async () => {
		const batch = [solve(), solve(), solve()];
		const first = await sync({ solves: batch });
		expect(first.status).toBe(200);
		expect(first.body.accepted).toHaveLength(3);
		expect(first.body.duplicates).toEqual([]);

		const second = await sync({ solves: batch });
		expect(second.status).toBe(200);
		expect(second.body.accepted).toEqual([]);
		expect(second.body.duplicates.sort()).toEqual(batch.map((s) => s.clientId).sort());
		expect(await db.$count(schema.solves, eq(schema.solves.userId, me.userId))).toBe(3);

		const rows = await db.select().from(schema.solves).where(eq(schema.solves.userId, me.userId));
		expect(rows.every((r) => r.ranked === false)).toBe(true);
		expect(rows.every((r) => r.sessionId !== null)).toBe(true);
	});

	it('rejects invalid solves with 400', async () => {
		const bad = [
			{ solves: [] },
			{ solves: Array.from({ length: 101 }, () => solve()) },
			{ solves: [solve({ eventId: 'nope' })] },
			{ solves: [solve({ timeMs: 0 })] },
			{ solves: [solve({ timeMs: 24 * 3600 * 1000 })] },
			{ solves: [solve({ penalty: 'plus4' })] },
			{ solves: [solve({ scramble: 'R '.repeat(1001) })] },
			{ solves: [solve({ createdAt: Date.now() + 10 * 60 * 1000 })] },
			{ solves: [solve({ clientId: 'not-a-uuid' })] },
			{ solves: [solve({ source: 'hacked' })] }
		];
		for (const body of bad) {
			expect((await sync(body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
		}
		expect(await db.$count(schema.solves)).toBe(0);
	});

	it('allows small clock skew', async () => {
		expect((await sync({ solves: [solve({ createdAt: Date.now() + 60_000 })] })).status).toBe(200);
	});

	it('429s a batch denser than one solve per second', async () => {
		const t = Date.now() - 60_000;
		const res = await sync({
			solves: [
				solve({ createdAt: t }),
				solve({ createdAt: t + 300 }),
				solve({ createdAt: t + 600 })
			]
		});
		expect(res.status).toBe(429);
		expect(res.body.error).toBe('too_fast');
	});

	it('429s past 600 solves an hour', async () => {
		const now = new Date();
		await db.insert(schema.solves).values(
			Array.from({ length: MAX_PER_HOUR - 1 }, (_, i) => ({
				userId: me.userId,
				eventId: '222',
				timeMs: 5000,
				scramble: 'R',
				clientId: `seed-${i}`,
				syncedAt: now
			}))
		);
		expect((await sync({ solves: [solve()] })).status).toBe(200);
		const over = await sync({ solves: [solve()] });
		expect(over.status).toBe(429);
		expect(over.body.error).toBe('hourly_limit');
	});

	it('recomputes PBs on the server, including an ao5 with a DNF', async () => {
		const t = Date.now() - 600_000;
		const times = [12_000, 10_000, 11_000, 9_000, 15_000];
		const batch = times.map((timeMs, i) =>
			solve({ timeMs, createdAt: t + i * 30_000, penalty: i === 4 ? 'dnf' : 'none' })
		);
		await sync({ solves: batch });
		const rows = await pbs(me.userId);
		const best = (kind: string) =>
			Math.min(...rows.filter((r) => r.kind === kind).map((r) => r.valueMs));
		expect(best('single')).toBe(9_000);
		// 12, 10, 11, 9, DNF -> drop 9 and DNF -> mean(12, 10, 11) = 11.00
		expect(best('ao5')).toBe(11_000);
		expect(rows.some((r) => r.kind === 'ao12')).toBe(false);
		const single = rows.filter((r) => r.kind === 'single').sort((a, b) => a.valueMs - b.valueMs)[0];
		const [solveRow] = await db
			.select()
			.from(schema.solves)
			.where(eq(schema.solves.id, single.solveIds[0]));
		expect(solveRow.timeMs).toBe(9_000);

		// A plus2 later on does not lower the PB; deleting the 9.00 does.
		await sync({ solves: [solve({ timeMs: 8_000, penalty: 'plus2', createdAt: t + 200_000 })] });
		expect(
			Math.min(...(await pbs(me.userId)).filter((r) => r.kind === 'single').map((r) => r.valueMs))
		).toBe(9_000);
	});
});

describe('POST /api/solves/delete', () => {
	it('deletes only own solves and recomputes PBs', async () => {
		const other = await login({ email: 'o@test.invalid', handle: 'other_one' });
		const mine = solve({ timeMs: 7_000 });
		const theirs = solve({ timeMs: 6_000 });
		await sync({ solves: [mine, solve({ timeMs: 9_000 })] });
		await sync({ solves: [theirs] }, other);

		const res = (await deletePOST(
			event(
				jsonRequest('http://x/api/solves/delete', { clientIds: [mine.clientId, theirs.clientId] }),
				me.locals
			) as never
		)) as Response;
		expect(res.status).toBe(200);
		expect((await res.json()).deleted).toEqual([mine.clientId]);
		expect(await db.$count(schema.solves, eq(schema.solves.userId, other.userId))).toBe(1);
		const singles = (await pbs(me.userId)).filter((r) => r.kind === 'single');
		expect(Math.min(...singles.map((r) => r.valueMs))).toBe(9_000);
	});
});

describe('GET /api/solves', () => {
	it('pulls own solves after a cursor, in pages', async () => {
		const other = await login({ email: 'o2@test.invalid', handle: 'other_two' });
		await sync({ solves: [solve({ eventId: '222' })] }, other);
		const batch = Array.from({ length: 5 }, () => solve());
		await sync({ solves: batch });

		const all = await pull('since=0');
		expect(all.status).toBe(200);
		expect(all.body.solves).toHaveLength(5);
		expect(all.body.solves[0]).toMatchObject({ sessionId: 'session-a', eventId: '333' });
		expect(all.body.next).toBeNull();

		const page1 = await pull('since=0&limit=3');
		expect(page1.body.solves).toHaveLength(3);
		const { since, afterId } = page1.body.next;
		const page2 = await pull(`since=${since}&afterId=${afterId}&limit=3`);
		expect(page2.body.solves).toHaveLength(2);
		const ids = [...page1.body.solves, ...page2.body.solves].map(
			(s: { clientId: string }) => s.clientId
		);
		expect(ids.sort()).toEqual(batch.map((s) => s.clientId).sort());

		const later = await pull(`since=${Date.now() + 1000}`);
		expect(later.body.solves).toEqual([]);
		expect((await pull('since=abc')).status).toBe(400);
	});
});
