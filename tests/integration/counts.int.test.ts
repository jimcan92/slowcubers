import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { manilaDay, METRICS } from '../../src/lib/counts.ts';
import { handle } from '../../src/hooks.server.ts';
import { addCounts, usage } from '../../src/lib/server/counts.ts';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { load } from '../../src/routes/admin/+page.server.ts';
import { POST } from '../../src/routes/api/count/+server.ts';
import { event, freshDb, jsonRequest, login, restoreEnv, run, solve } from './helpers.ts';

let db: Db;

beforeEach(async () => {
	db = await freshDb();
});

afterAll(restoreEnv);

const URL_ = 'http://127.0.0.1/api/count';

async function post(body: unknown, headers: Record<string, string> = {}) {
	const request = jsonRequest(URL_, body);
	for (const [k, v] of Object.entries(headers)) request.headers.set(k, v);
	const out = await run(POST, event(request));
	if (out.kind !== 'response') throw new Error(out.kind);
	return out.response;
}

const rows = () => db.select().from(schema.dailyCounts);

describe('POST /api/count', () => {
	it('adds one to each total of the day and answers 204', async () => {
		const res = await post({ events: ['open', 'new'] });
		expect(res.status).toBe(204);
		expect(await res.text()).toBe('');
		await post({ events: ['open'] });
		const day = manilaDay(Date.now());
		expect((await rows()).sort((a, b) => a.metric.localeCompare(b.metric))).toEqual([
			{ day, metric: 'new', count: 1 },
			{ day, metric: 'open', count: 2 }
		]);
	});

	it.each([
		{ events: ['closed'] },
		{ events: ['open', 'from:elsewhere'] },
		{ events: [] },
		{ events: Array(METRICS.length + 1).fill('open') },
		{ events: 'open' },
		{ events: ['open'], day: '2020-01-01' },
		{ events: ['open'], count: 5 },
		{},
		null
	])('refuses %j and makes no row', async (body) => {
		expect((await post(body)).status).toBe(400);
		expect(await rows()).toEqual([]);
	});

	it('counts something named twice once', async () => {
		await post({ events: ['open', 'open'] });
		expect((await rows())[0].count).toBe(1);
	});

	it('adds up posts that come at the same time', async () => {
		await Promise.all(
			Array.from({ length: 40 }, (_, i) =>
				post({ events: i % 2 ? ['open', 'solve'] : ['solve', 'open'] })
			)
		);
		expect((await rows()).map((r) => r.count)).toEqual([40, 40]);
	});

	it('limits each address, not everyone', async () => {
		const from = (ip: string) => post({ events: ['open'] }, { 'cf-connecting-ip': ip });
		for (let i = 0; i < 60; i++) expect((await from('198.51.100.1')).status).toBe(204);
		const refused = await from('198.51.100.1');
		expect(refused.status).toBe(429);
		expect(refused.headers.get('retry-after')).toBeTruthy();
		expect((await from('198.51.100.2')).status).toBe(204);
		expect((await rows())[0].count).toBe(61);
	});

	it('stores nothing about who sent it, and logs nothing', async () => {
		const log = (['log', 'info', 'warn', 'error'] as const).map((m) =>
			vi.spyOn(console, m).mockImplementation(() => {})
		);
		await post(
			{ events: ['open'] },
			{ 'cf-connecting-ip': '198.51.100.9', 'user-agent': 'SecretBrowser/1.0', cookie: 'a=b' }
		);
		for (const spy of log) {
			expect(spy).not.toHaveBeenCalled();
			spy.mockRestore();
		}
		expect(Object.keys((await rows())[0]).sort()).toEqual(['count', 'day', 'metric']);
		for (const table of [schema.auditLog, schema.session, schema.user]) {
			expect(await db.select().from(table)).toEqual([]);
		}
	});

	it('answers 503 without a database', async () => {
		delete process.env.DATABASE_URL;
		expect((await post({ events: ['open'] })).status).toBe(503);
	});

	it('is closed to forms of other sites', async () => {
		const res = await handle({
			event: {
				request: new Request(URL_, {
					method: 'POST',
					headers: { 'content-type': 'text/plain', origin: 'https://evil.test' },
					body: '{"events":["open"]}'
				}),
				url: new URL(URL_),
				locals: {},
				route: { id: '/api/count' }
			} as never,
			resolve: async () => new Response('reached')
		});
		expect(res.status).toBe(403);
	});
});

it('the day changes at midnight in Manila', async () => {
	await addCounts(db, ['open'], Date.parse('2026-12-23T15:59:59.999Z'));
	await addCounts(db, ['open'], Date.parse('2026-12-23T16:00:00Z'));
	expect((await rows()).map((r) => r.day).sort()).toEqual(['2026-12-23', '2026-12-24']);
});

describe('usage', () => {
	const now = new Date('2026-12-23T01:00:00+08:00');
	const daysAgo = (n: number, hours = 0) =>
		new Date(now.getTime() - n * 86_400_000 + hours * 3_600_000);

	it('is all zeros on an empty database, with every day there', async () => {
		const u = await usage(db, now);
		expect(u.days).toHaveLength(30);
		expect(u.days[0]).toEqual({ day: '2026-11-24', open: 0, new: 0, solve: 0, installed: 0 });
		expect(u.days[29].day).toBe('2026-12-23');
		const none = { now: 0, before: 0 };
		const all = { today: none, week: none, month: none };
		expect(u.devices).toEqual({ open: all, new: all, solve: all, installed: all });
		expect(u.accounts).toEqual({ total: 0, created: all });
		expect(u.synced).toEqual({ members: all, solves: all });
		expect(u.sources.map((s) => s.counts)).toEqual([all, all, all, all]);
	});

	it('adds up the days of each period and of the one before', async () => {
		// 1 today, 2 yesterday, 4 at the first day of 7, 8 just before it, and so on.
		const at = [0, 1, 6, 7, 13, 14, 29, 30, 59, 60];
		await db
			.insert(schema.dailyCounts)
			.values(
				at.map((n, i) => ({ day: manilaDay(daysAgo(n).getTime()), metric: 'open', count: 2 ** i }))
			);
		await db.insert(schema.dailyCounts).values({ day: '2026-12-22', metric: 'from:qr', count: 3 });
		const u = await usage(db, now);
		expect(u.devices.open).toEqual({
			today: { now: 1, before: 2 },
			week: { now: 1 + 2 + 4, before: 8 + 16 },
			month: { now: 1 + 2 + 4 + 8 + 16 + 32 + 64, before: 128 + 256 }
		});
		expect(u.days.at(-2)).toMatchObject({ day: '2026-12-22', open: 2, new: 0 });
		expect(u.sources.find((s) => s.id === 'qr')?.counts.today).toEqual({ now: 0, before: 3 });
	});

	it('counts accounts, members who synced and their solves', async () => {
		const made = [daysAgo(0), daysAgo(0, -2), daysAgo(6), daysAgo(20), daysAgo(45), daysAgo(400)];
		await db
			.insert(schema.user)
			.values(made.map((createdAt, i) => ({ id: `u${i}`, name: 'N', email: `${i}@x`, createdAt })));
		const add = (userId: string, syncedAt: Date, n: number) =>
			db.insert(schema.solves).values(
				Array.from({ length: n }, () => {
					const { clientId, eventId, timeMs, scramble } = solve();
					// Made long before: only the time of the sync counts.
					return { userId, clientId, eventId, timeMs, scramble, createdAt: daysAgo(300), syncedAt };
				})
			);
		await add('u1', daysAgo(0), 3);
		await add('u1', daysAgo(1), 2);
		await add('u2', daysAgo(1), 1);
		await add('u2', daysAgo(40), 5);
		await add('u3', daysAgo(90), 7);

		const u = await usage(db, now);
		expect(u.accounts).toEqual({
			total: 6,
			created: {
				today: { now: 1, before: 1 },
				week: { now: 3, before: 0 },
				month: { now: 4, before: 1 }
			}
		});
		expect(u.synced).toEqual({
			members: {
				today: { now: 1, before: 2 },
				week: { now: 2, before: 0 },
				month: { now: 2, before: 1 }
			},
			solves: {
				today: { now: 3, before: 3 },
				week: { now: 6, before: 0 },
				month: { now: 6, before: 5 }
			}
		});
	});
});

describe('/admin', () => {
	const open = (locals?: App.Locals) =>
		run(load, event(new Request('http://127.0.0.1/admin'), locals));

	it('sends visitors to /login and hides itself from members and mods', async () => {
		expect(await open()).toEqual({ kind: 'redirect', status: 303, location: '/login' });
		for (const role of ['member', 'mod'] as const) {
			const me = await login({ email: `${role}@test.invalid`, handle: `a_${role}`, role });
			expect(await open(me.locals)).toEqual({ kind: 'error', status: 404 });
		}
		const noProfile = await login({ email: 'none@test.invalid' });
		expect(await open(noProfile.locals)).toEqual({ kind: 'error', status: 404 });
	});

	it('shows an admin totals, and nobody by name', async () => {
		await login({ email: 'ana@test.invalid', name: 'Ana Cruz', handle: 'ana_cruz' });
		const boss = await login({ email: 'boss@test.invalid', handle: 'boss', role: 'admin' });
		const out = await open(boss.locals);
		if (out.kind !== 'data') throw new Error(out.kind);
		expect(out.data).toMatchObject({ usage: { accounts: { total: 2 } } });
		expect(JSON.stringify(out.data)).not.toMatch(/ana|boss|@/i);
	});

	it('is kept by no cache', async () => {
		const boss = await login({ email: 'boss@test.invalid', handle: 'boss', role: 'admin' });
		const url = new URL('http://127.0.0.1/admin');
		const res = await handle({
			event: {
				request: new Request(url, { headers: { cookie: boss.cookieHeader } }),
				url,
				locals: {},
				cookies: { get: () => undefined, set: () => {}, delete: () => {}, getAll: () => [] },
				route: { id: '/admin' },
				isSubRequest: false
			} as never,
			resolve: async () => new Response('ok')
		});
		expect(res.headers.get('cache-control')).toBe('private, no-store');
	});
});

it('finds the synced solves with the small index', async () => {
	await login({ email: 'ana@test.invalid', handle: 'ana_cruz' });
	await db.execute(sql`insert into solves (user_id, event_id, time_ms, scramble, client_id, synced_at)
		select u.id, '333', 9000, repeat('R U ', 25), i::text, now() - (60000 - i) * interval '10 minutes'
		from "user" u, generate_series(1, 60000) i`);
	await db.execute(sql`vacuum analyze solves`);
	const res = (await db.execute(
		sql`explain select user_id, count(*) from solves where synced_at >= now() - interval '60 days' group by user_id`
	)) as unknown as { rows: Record<string, string>[] };
	expect(res.rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('solves_synced_brin');
});
