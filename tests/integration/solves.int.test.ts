import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { POST as syncPOST } from '../../src/routes/api/solves/sync/+server.ts';
import { POST as deletePOST } from '../../src/routes/api/solves/delete/+server.ts';
import { POST as updatePOST } from '../../src/routes/api/solves/update/+server.ts';
import { GET as pullGET } from '../../src/routes/api/solves/+server.ts';
import { GET as deletionsGET } from '../../src/routes/api/solves/deletions/+server.ts';
import { purge, softDeleteAccount } from '../../src/lib/server/accounts/deletion.ts';
import { MAX_PER_HOUR, MAX_UPDATES } from '../../src/lib/server/solves.ts';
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

async function update(solves: unknown[], who: Login | null = me) {
	const res = (await updatePOST(
		event(jsonRequest('http://x/api/solves/update', { solves }), who?.locals) as never
	)) as Response;
	return { status: res.status, body: await res.json() };
}

async function pull(query: string, who: Login = me) {
	const res = (await pullGET(
		event(new Request(`http://x/api/solves?${query}`), who.locals) as never
	)) as Response;
	return { status: res.status, body: await res.json() };
}

async function remove(clientIds: string[], who: Login = me) {
	const res = (await deletePOST(
		event(jsonRequest('http://x/api/solves/delete', { clientIds }), who.locals) as never
	)) as Response;
	expect(res.status).toBe(200);
	return (await res.json()).deleted as string[];
}

async function deletions(query = 'since=0', who: Login | null = me) {
	const res = (await deletionsGET(
		event(new Request(`http://x/api/solves/deletions?${query}`), who?.locals) as never
	)) as Response;
	return { status: res.status, headers: res.headers, body: await res.json() };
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

describe('POST /api/solves/update', () => {
	const row = async (clientId: string) =>
		(await db.select().from(schema.solves).where(eq(schema.solves.clientId, clientId)))[0];
	const bests = async () =>
		(await db.select().from(schema.memberBests).where(eq(schema.memberBests.userId, me.userId)))[0];
	const history = async () =>
		(await pbs(me.userId))
			.map(({ kind, valueMs, solveIds, achievedAt }) => ({ kind, valueMs, solveIds, achievedAt }))
			.sort((a, b) => a.kind.localeCompare(b.kind) || b.valueMs - a.valueMs);

	/** Five solves in one session, all ranked, with an Ao5 of 11.00. */
	async function five() {
		const batch = [12_000, 10_000, 11_000, 9_000, 15_000].map((timeMs) => solve({ timeMs }));
		await sync({ solves: batch });
		await db.update(schema.solves).set({ ranked: true });
		return batch;
	}

	it('needs a member, valid edits and no more than fit', async () => {
		const s = solve();
		expect((await update([s], null)).status).toBe(401);
		const noProfile = await login({ email: 'np3@test.invalid' });
		expect((await update([s], noProfile)).status).toBe(403);
		expect((await update([])).status).toBe(400);
		expect((await update([{ ...s, timeMs: 0 }])).status).toBe(400);
		const long = await update([s, { ...s, comment: 'x'.repeat(201) }]);
		expect(long.status).toBe(400);
		expect(Object.keys(long.body.fields)).toEqual(['solves.1.comment']);
		const many = (n: number) =>
			Array.from({ length: n }, () => ({ ...s, clientId: crypto.randomUUID() }));
		expect((await update(many(MAX_UPDATES + 1))).status).toBe(400);
		expect((await update(many(MAX_UPDATES))).body).toEqual({ updated: [] });
	});

	it('a moved or commented solve keeps its id, rank and place in the PBs', async () => {
		const batch = await five();
		const before = await history();
		const old = await row(batch[3].clientId);
		expect((await bests()).ao5Ms).toBe(11_000);

		const moved = { ...batch[3], sessionId: 'session-b', comment: ' Lucky\0 skip ' };
		expect((await update([moved])).body).toEqual({ updated: [moved.clientId] });
		const now = await row(moved.clientId);
		expect(now).toMatchObject({ id: old.id, ranked: true, comment: 'Lucky skip' });
		expect(now.syncedAt).toEqual(old.syncedAt);
		expect(now.sessionId).not.toBe(old.sessionId);
		expect(await history()).toEqual(before);
		// Friends see averages per session, as the timer counts them.
		expect(await bests()).toMatchObject({ singleMs: 9_000, ao5Ms: null });

		await update([batch[3]]);
		expect((await bests()).ao5Ms).toBe(11_000);
		expect((await row(moved.clientId)).comment).toBe('Lucky skip');
	});

	it('a new result loses the rank and counts for the PBs at once', async () => {
		const batch = await five();
		await update([{ ...batch[3], penalty: 'dnf' }, batch[0]]);
		expect((await row(batch[3].clientId)).ranked).toBe(false);
		expect((await row(batch[0].clientId)).ranked).toBe(true);
		expect((await bests()).singleMs).toBe(10_000);
	});

	it('edits only own solves and leaves out those that are gone', async () => {
		const other = await login({ email: 'o6@test.invalid', handle: 'other_six' });
		const [mine, gone, theirs] = [solve(), solve(), solve()];
		await sync({ solves: [mine, gone] });
		await sync({ solves: [theirs] }, other);
		await remove([gone.clientId]);
		const res = await update([mine, gone, theirs].map((s) => ({ ...s, comment: 'Hi' })));
		expect(res.body).toEqual({ updated: [mine.clientId] });
		expect((await row(theirs.clientId)).comment).toBeNull();
	});

	it('reaches devices that already have the solve, and is no new solve', async () => {
		const s = solve();
		await sync({ solves: [s, solve()] });
		const [first] = (await pull('since=0')).body.solves;
		expect(first).toMatchObject({ comment: null });
		const after = `since=${first.syncedAt + 1}`;
		expect((await pull(after)).body.solves).toEqual([]);

		await new Promise((r) => setTimeout(r, 5));
		await update([{ ...s, sessionId: 'session-b', comment: 'Hi' }]);
		const { solves } = (await pull(after)).body;
		expect(solves).toHaveLength(1);
		expect(solves[0]).toMatchObject({
			clientId: s.clientId,
			sessionId: 'session-b',
			comment: 'Hi'
		});
		expect(solves[0].syncedAt).toBeGreaterThan(first.syncedAt);
		// The pages go on after an edit, also in the same millisecond.
		const page = (await pull('since=0&limit=1')).body;
		const rest = await pull(`since=${page.next.since}&afterId=${page.next.afterId}&limit=1`);
		expect([...page.solves, ...rest.body.solves].map((x) => x.sessionId)).toEqual([
			'session-a',
			'session-b'
		]);
		expect((await deletions()).body.clientIds).toEqual([]);
	});

	it('a removed comment is told apart from one that never was', async () => {
		const s = { ...solve(), comment: 'Hi' };
		await sync({ solves: [s] });
		const comment = async () => (await pull('since=0')).body.solves[0].comment;
		expect(await comment()).toBe('Hi');
		await update([{ ...s, comment: '' }]);
		expect(await comment()).toBe('');

		// An older version edits: delete and send again, without the field.
		await update([s]);
		await remove([s.clientId]);
		const { comment: _, ...old } = s;
		await sync({ solves: [old] });
		expect(await comment()).toBeNull();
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

describe('GET /api/solves/deletions', () => {
	it('needs a member, a valid query, and is rate limited and never cached', async () => {
		expect((await deletions('since=0', null)).status).toBe(401);
		const noProfile = await login({ email: 'np2@test.invalid' });
		expect((await deletions('since=0', noProfile)).status).toBe(403);
		expect((await deletions('since=abc')).status).toBe(400);
		expect((await deletions('limit=501')).status).toBe(400);
		const ok = await deletions();
		expect(ok.status).toBe(200);
		expect(ok.headers.get('cache-control')).toBe('private, no-store');
		expect(ok.body).toEqual({ clientIds: [], next: null, lastDeletedAt: null });
		let limited = 0;
		for (let i = 0; i < 60; i++) if ((await deletions()).status === 429) limited++;
		expect(limited).toBeGreaterThan(0);
	});

	it('lists only solves that were really deleted, and only to their owner', async () => {
		const other = await login({ email: 'o3@test.invalid', handle: 'other_three' });
		const mine = solve();
		const theirs = solve();
		await sync({ solves: [mine] });
		await sync({ solves: [theirs] }, other);

		const before = Date.now();
		expect(await remove([mine.clientId, theirs.clientId, crypto.randomUUID()])).toEqual([
			mine.clientId
		]);
		const res = await deletions();
		expect(res.body.clientIds).toEqual([mine.clientId]);
		expect(res.body.lastDeletedAt).toBeGreaterThanOrEqual(before);
		expect((await deletions('since=0', other)).body.clientIds).toEqual([]);

		await remove([theirs.clientId], other);
		expect((await deletions()).body.clientIds).toEqual([mine.clientId]);
		expect((await deletions('since=0', other)).body.clientIds).toEqual([theirs.clientId]);
		// Resuming from the last page re-reads that millisecond and nothing older.
		expect((await deletions(`since=${res.body.lastDeletedAt + 1}`)).body.clientIds).toEqual([]);
	});

	it('an edit (delete + re-push) and an undo leave the solve alive without a tombstone', async () => {
		const s = solve();
		const deleted = solve();
		await sync({ solves: [s, deleted] });
		await remove([s.clientId, deleted.clientId]);
		expect((await deletions()).body.clientIds).toHaveLength(2);

		const back = await sync({ solves: [{ ...s, penalty: 'plus2' }] });
		expect(back.body.accepted).toEqual([s.clientId]);
		expect((await deletions()).body.clientIds).toEqual([deleted.clientId]);
		const { solves } = (await pull('since=0')).body;
		expect(solves).toHaveLength(1);
		expect(solves[0]).toMatchObject({ clientId: s.clientId, penalty: 'plus2' });

		// Deleting it again is reported again.
		await remove([s.clientId]);
		expect((await deletions()).body.clientIds.sort()).toEqual(
			[s.clientId, deleted.clientId].sort()
		);
	});

	it("re-pushing a solve leaves another member's tombstone with the same id alone", async () => {
		const other = await login({ email: 'o4@test.invalid', handle: 'other_four' });
		const s = solve();
		await sync({ solves: [s] }, other);
		await remove([s.clientId], other);
		await sync({ solves: [s] });
		expect((await deletions('since=0', other)).body.clientIds).toEqual([s.clientId]);
	});

	it('refreshes an existing tombstone so a cursor past it sees it again', async () => {
		const s = solve();
		await sync({ solves: [s] });
		await db
			.insert(schema.solveDeletions)
			.values({ userId: me.userId, clientId: s.clientId, deletedAt: new Date(1_000) });
		const [old] = await db.select().from(schema.solveDeletions);
		await remove([s.clientId]);
		const rows = await db.select().from(schema.solveDeletions);
		expect(rows).toHaveLength(1);
		expect(rows[0].id).toBeGreaterThan(old.id);
		expect((await deletions(`since=1000&afterId=${old.id}`)).body.clientIds).toEqual([s.clientId]);
	});

	it('pages through deletions made in the same millisecond', async () => {
		const batch = Array.from({ length: 5 }, () => solve());
		await sync({ solves: batch });
		await remove(batch.map((s) => s.clientId));
		const seen: string[] = [];
		let query = 'since=0&limit=2';
		for (let page = 0; page < 3; page++) {
			const { body } = await deletions(query);
			seen.push(...body.clientIds);
			if (!body.next) break;
			query = `since=${body.next.since}&afterId=${body.next.afterId}&limit=2`;
		}
		expect(seen).toHaveLength(5);
		expect([...seen].sort()).toEqual(batch.map((s) => s.clientId).sort());
	});

	it('goes away with the account', async () => {
		const s = solve();
		await sync({ solves: [s] });
		await remove([s.clientId]);
		await softDeleteAccount(db, me.userId, { now: new Date(Date.now() - 8 * 24 * 3600 * 1000) });
		await purge(db);
		expect(await db.$count(schema.solveDeletions)).toBe(0);
	});
});

describe('the account header', () => {
	it('409s on every endpoint for another account; the same one or none is fine', async () => {
		const other = await login({ email: 'o5@test.invalid', handle: 'other_five' });
		const s = solve();
		const endpoints = [
			[syncPOST, () => jsonRequest('http://x/api/solves/sync', { solves: [s] })],
			[pullGET, () => new Request('http://x/api/solves')],
			[deletionsGET, () => new Request('http://x/api/solves/deletions')],
			[updatePOST, () => jsonRequest('http://x/api/solves/update', { solves: [s] })],
			[deletePOST, () => jsonRequest('http://x/api/solves/delete', { clientIds: [s.clientId] })]
		] as const;
		const call = async (i: number, user?: string) => {
			const [handler, request] = endpoints[i];
			const req = request();
			if (user !== undefined) req.headers.set('x-slowcubers-user', user);
			return (await handler(event(req, me.locals) as never)) as Response;
		};
		for (let i = 0; i < endpoints.length; i++) {
			const refused = await call(i, other.userId);
			expect(refused.status).toBe(409);
			expect(await refused.json()).toEqual({ error: 'other_account' });
			if (i === 0) expect(await db.$count(schema.solves)).toBe(0);
			expect((await call(i, me.userId)).status).toBe(200);
			expect((await call(i)).status).toBe(200);
		}
	});
});
