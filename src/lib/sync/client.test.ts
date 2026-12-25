import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	SlowCubersDb,
	createSession,
	defaultSessionId,
	deleteSession,
	deleteSolve,
	listSessions,
	mergeSession,
	saveSolve,
	updateSolve,
	type StoredSolve
} from '#lib/timer/db.ts';
import {
	BATCH,
	MAX_BACKOFF_MS,
	MIN_BACKOFF_MS,
	SyncClient,
	SyncScheduler,
	UPDATE_BATCH,
	USER_HEADER,
	cursorKey,
	deletionCursorKey,
	type PulledSolve
} from './client.ts';

type Handler = (
	path: string,
	body: unknown
) => { status?: number; json?: unknown; headers?: Record<string, string> };

function mockFetch(handler: Handler) {
	const calls: { path: string; body: unknown }[] = [];
	const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const path = String(input);
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ path, body });
		const r = handler(path, body);
		return new Response(JSON.stringify(r.json ?? {}), {
			status: r.status ?? 200,
			headers: { 'content-type': 'application/json', ...r.headers }
		});
	});
	return { fn: fn as unknown as typeof fetch, calls };
}

function memoryStorage() {
	const m = new Map<string, string>();
	return {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		m
	};
}

/** Answers both pull endpoints with nothing new. */
const EMPTY_PULL = { json: { solves: [], clientIds: [], next: null, lastDeletedAt: null } };

/** Accepts every pushed solve; pull returns `pulled` once. */
function happyServer(pulled: PulledSolve[] = []) {
	let served = false;
	return (path: string, body: unknown): ReturnType<Handler> => {
		if (path === '/api/solves/sync') {
			const ids = (body as { solves: { clientId: string }[] }).solves.map((s) => s.clientId);
			return { json: { accepted: ids, duplicates: [] } };
		}
		if (path === '/api/solves/delete')
			return { json: { deleted: (body as { clientIds: string[] }).clientIds } };
		if (path.startsWith('/api/solves?')) {
			const solves = served ? [] : pulled;
			served = true;
			return { json: { solves, next: null } };
		}
		return { status: 404 };
	};
}

let db: SlowCubersDb;
let n = 0;
let t = 1_700_000_000_000;
const now = () => t;

beforeEach(async () => {
	db = new SlowCubersDb(`sync-${++n}`);
	await db.open();
});

afterEach(async () => {
	await db.delete();
});

const sessionId = defaultSessionId('333');

async function addSolves(count: number, start = 1_700_000_000_000) {
	const out = [];
	for (let i = 0; i < count; i++) {
		out.push(
			await saveSolve(db, {
				eventId: '333',
				sessionId,
				timeMs: 10_000 + i,
				penalty: 'none',
				scramble: 'R',
				createdAt: start + i * 20_000
			})
		);
	}
	return out;
}

function client(
	handler: Handler,
	extra: Partial<ConstructorParameters<typeof SyncClient>[0]> = {}
) {
	const f = mockFetch(handler);
	const storage = memoryStorage();
	const c = new SyncClient({ db, userId: 'u1', fetch: f.fn, storage, now, ...extra });
	return { c, calls: f.calls, storage };
}

describe('push', () => {
	it('sends unsynced solves oldest first in batches of 100 and marks them synced', async () => {
		await addSolves(BATCH + 30);
		const { c, calls } = client(happyServer());
		await c.run();
		const pushes = calls.filter((x) => x.path === '/api/solves/sync');
		expect(pushes.map((p) => (p.body as { solves: unknown[] }).solves.length)).toEqual([100, 30]);
		const first = (pushes[0].body as { solves: { createdAt: number }[] }).solves;
		expect(first[0].createdAt).toBeLessThan(first[1].createdAt);
		const rows = await db.solves.toArray();
		expect(rows.every((r) => r.syncedAt === t && r.serverKnown)).toBe(true);
		expect(c.status).toBe('idle');

		calls.length = 0;
		await c.run();
		expect(calls.filter((x) => x.path === '/api/solves/sync')).toHaveLength(0);
	});

	it('sends imported solves last, as typed-in times', async () => {
		const old = await saveSolve(db, {
			eventId: '333',
			sessionId,
			timeMs: 9000,
			penalty: 'none',
			scramble: 'R',
			source: 'import',
			createdAt: 1_600_000_000_000
		});
		const [today] = await addSolves(1);
		const { c, calls } = client(happyServer());
		await c.run();
		const sent = calls
			.filter((x) => x.path === '/api/solves/sync')
			.flatMap((x) => (x.body as { solves: { clientId: string; source: string }[] }).solves);
		expect(sent.map((s) => [s.clientId, s.source])).toEqual([
			[today.clientId, 'timer'],
			[old.clientId, 'manual']
		]);
	});

	it('marks duplicates synced too and sends DNFs with a positive time', async () => {
		const [a] = await addSolves(1);
		await updateSolve(db, a.clientId, { penalty: 'dnf', timeMs: 0 });
		const { c, calls } = client((path, body) =>
			path === '/api/solves/sync'
				? {
						json: {
							accepted: [],
							duplicates: [(body as { solves: { clientId: string }[] }).solves[0].clientId]
						}
					}
				: EMPTY_PULL
		);
		await c.run();
		expect((calls[0].body as { solves: { timeMs: number }[] }).solves[0].timeMs).toBe(1);
		expect((await db.solves.get(a.clientId))?.syncedAt).toBe(t);
	});

	it('deletes synced solves on the server and, if that has no updates, re-sends edited ones', async () => {
		const [a, b] = await addSolves(2);
		const { c, calls } = client(happyServer());
		await c.run();

		await deleteSolve(db, a.clientId);
		await updateSolve(db, b.clientId, { penalty: 'plus2' });
		calls.length = 0;
		await c.run();
		expect(calls[0].path).toBe('/api/solves/update');
		expect(calls[1]).toEqual({
			path: '/api/solves/delete',
			body: { clientIds: [a.clientId, b.clientId] }
		});
		const push = calls.find((x) => x.path === '/api/solves/sync');
		expect(
			(push?.body as { solves: { clientId: string; penalty: string }[] }).solves
		).toMatchObject([{ clientId: b.clientId, penalty: 'plus2' }]);
		const rowA = await db.solves.get(a.clientId);
		expect(rowA).toMatchObject({ deleted: true, serverKnown: false });
		expect(rowA?.syncedAt).not.toBeNull();
		expect(await db.solves.get(b.clientId)).toMatchObject({ serverKnown: true, syncedAt: t });
	});

	it('never sends never-synced deleted solves or non-uuid ids', async () => {
		const [a] = await addSolves(1);
		await deleteSolve(db, a.clientId);
		await saveSolve(db, {
			clientId: 'legacy-1',
			eventId: '333',
			sessionId,
			timeMs: 1,
			penalty: 'none',
			scramble: ''
		});
		const { c, calls } = client(happyServer());
		await c.run();
		expect(calls.filter((x) => x.body !== undefined)).toEqual([]);
		expect((await db.solves.get('legacy-1'))?.syncedAt).toBe(-1);
	});

	it('halves the batch on too_fast and keeps refused solves local on 400', async () => {
		await addSolves(4);
		const sizes: number[] = [];
		const { c } = client((path, body) => {
			if (path !== '/api/solves/sync') return EMPTY_PULL;
			const solves = (body as { solves: { clientId: string; timeMs: number }[] }).solves;
			sizes.push(solves.length);
			if (solves.length > 2) return { status: 429, json: { error: 'too_fast' } };
			const bad = solves.findIndex((s) => s.timeMs === 10_001);
			if (bad >= 0)
				return {
					status: 400,
					json: { error: 'invalid_body', fields: { [`solves.${bad}.eventId`]: ['x'] } }
				};
			return { json: { accepted: solves.map((s) => s.clientId), duplicates: [] } };
		});
		await c.run();
		expect(sizes).toEqual([4, 2, 2, 1]);
		const rows = await db.solves.toArray();
		expect(rows.map((r) => r.syncedAt).sort()).toEqual([-1, t, t, t].sort());
		expect(c.status).toBe('idle');
	});

	it('does not mark a solve edited while the request was in flight', async () => {
		const [a] = await addSolves(1);
		const { c } = client((path) => {
			if (path === '/api/solves/sync') {
				// Simulate a user edit racing the request: the row changes after it was read.
				void updateSolve(db, a.clientId, { penalty: 'dnf' });
				return { json: { accepted: [a.clientId], duplicates: [] } };
			}
			return EMPTY_PULL;
		});
		await c.run();
		await new Promise((r) => setTimeout(r, 10));
		expect((await db.solves.get(a.clientId))?.syncedAt).toBeNull();
	});
});

describe('edits', () => {
	type Sent = { clientId: string; sessionId: string; comment?: string }[];

	/** A server with updates that has the solves in `has`. */
	function newServer(has: Set<string>, pulled: PulledSolve[] = []) {
		const happy = happyServer(pulled);
		return (path: string, body: unknown): ReturnType<Handler> => {
			if (path !== '/api/solves/update') return happy(path, body);
			const ids = (body as { solves: Sent }).solves.map((s) => s.clientId);
			return { json: { updated: ids.filter((id) => has.has(id)) } };
		};
	}

	/** Solves that this device and the server have. */
	async function synced(count: number) {
		const solves = await addSolves(count);
		await client(happyServer()).c.run();
		return { solves, has: new Set(solves.map((s) => s.clientId)) };
	}
	const posts = (calls: { path: string; body: unknown }[]) =>
		calls.filter((x) => x.body !== undefined);

	it('go in place: a moved solve is never deleted and sent again', async () => {
		const { solves, has } = await synced(UPDATE_BATCH + 1);
		const session = await createSession(db, '333', 'Two');
		await mergeSession(db, { id: sessionId, eventId: '333' }, session.id);
		const { c, calls } = client(newServer(has));
		await c.run();
		expect(posts(calls).map((x) => x.path)).toEqual(['/api/solves/update', '/api/solves/update']);
		const sent = posts(calls).flatMap((x) => (x.body as { solves: Sent }).solves);
		expect(sent).toHaveLength(solves.length);
		expect(sent.every((s) => s.sessionId === session.id && !('comment' in s))).toBe(true);
		expect(await db.solves.filter((s) => s.syncedAt === null).count()).toBe(0);
	});

	it('of a solve that another device deleted send it as new', async () => {
		const { solves } = await synced(1);
		await updateSolve(db, solves[0].clientId, { comment: 'Nice cross' });
		const { c, calls } = client(newServer(new Set()));
		await c.run();
		expect(posts(calls).map((x) => x.path)).toEqual([
			'/api/solves/update',
			'/api/solves/delete',
			'/api/solves/sync'
		]);
		expect((posts(calls)[2].body as { solves: Sent }).solves[0].comment).toBe('Nice cross');
		expect(await db.solves.get(solves[0].clientId)).toMatchObject({ syncedAt: t });
	});

	it('that the server refuses stay local and are not sent another way', async () => {
		const { solves, has } = await synced(2);
		for (const s of solves) await updateSolve(db, s.clientId, { comment: s.clientId });
		const happy = newServer(has);
		const { c, calls } = client((path, body) =>
			path === '/api/solves/update' && (body as { solves: Sent }).solves.length === 2
				? { status: 400, json: { fields: { 'solves.0.comment': ['x'] } } }
				: happy(path, body)
		);
		await c.run();
		expect(posts(calls).map((x) => x.path)).toEqual(['/api/solves/update', '/api/solves/update']);
		const rows = await Promise.all(solves.map((s) => db.solves.get(s.clientId)));
		expect(rows.map((r) => r?.syncedAt)).toEqual([-1, t]);
	});

	it.each([
		['a move', { sessionId: 'elsewhere' }],
		['a comment', { comment: 'Late' }]
	])('%s made while the request runs is sent next time', async (_, change) => {
		const { solves, has } = await synced(1);
		const id = solves[0].clientId;
		await updateSolve(db, id, { penalty: 'plus2' });
		const happy = newServer(has);
		let raced = false;
		const requests: { path: string; body: unknown }[] = [];
		const c = new SyncClient({
			db,
			userId: 'u1',
			now,
			fetch: (async (path: string, init?: RequestInit) => {
				const body = init?.body ? JSON.parse(String(init.body)) : undefined;
				requests.push({ path, body });
				if (path === '/api/solves/update' && !raced) {
					raced = true;
					await db.solves.update(id, { ...change, syncedAt: null });
				}
				const r = happy(path, body);
				return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
			}) as unknown as typeof fetch
		});
		await c.run();
		expect((await db.solves.get(id))?.syncedAt).toBeNull();
		await c.run();
		expect((await db.solves.get(id))?.syncedAt).toBe(t);
		expect(posts(requests).map((x) => x.path)).toEqual([
			'/api/solves/update',
			'/api/solves/update'
		]);
		expect(posts(requests)[1].body).toMatchObject({ solves: [change] });
	});

	it('cut a long comment and tell the server of a removed one', async () => {
		const { solves, has } = await synced(2);
		await updateSolve(db, solves[0].clientId, { comment: ` ${'x'.repeat(300)}` });
		await updateSolve(db, solves[1].clientId, { comment: '' });
		const { c, calls } = client(newServer(has));
		await c.run();
		const sent = (posts(calls)[0].body as { solves: Sent }).solves;
		expect(sent.map((s) => s.comment)).toEqual(['x'.repeat(200), '']);
	});

	describe('from other devices', () => {
		const pulled = (s: StoredSolve, extra: Partial<PulledSolve>): PulledSolve => ({
			...s,
			source: 'timer',
			comment: null,
			syncedAt: t + 1000,
			...extra
		});
		/** What this device has after a pull that brings `extra`. */
		async function after(comment: string | undefined, extra: Partial<PulledSolve>) {
			const { solves } = await synced(1);
			const id = solves[0].clientId;
			if (comment !== undefined) await db.solves.update(id, { comment });
			const { c } = client(happyServer([pulled(solves[0], extra)]));
			const changed = await c.pull();
			return { changed, row: await db.solves.get(id) };
		}

		it('a move arrives, with its session', async () => {
			const { changed, row } = await after(undefined, { sessionId: 'their-session' });
			expect(changed).toBe(1);
			expect(row).toMatchObject({ sessionId: 'their-session', syncedAt: t + 1000 });
			expect(await db.sessions.get('their-session')).toMatchObject({ name: 'Synced session' });
		});

		it('a comment arrives, is replaced and is removed', async () => {
			expect((await after(undefined, { comment: 'New' })).row?.comment).toBe('New');
			expect((await after('Old', { comment: 'New' })).row?.comment).toBe('New');
			expect((await after('Old', { comment: '' })).row?.comment).toBe('');
			expect(await after('Same', { comment: 'Same' })).toMatchObject({ changed: 0 });
		});

		it('a server without comments wipes none', async () => {
			const { changed, row } = await after('Mine', { comment: undefined });
			expect(changed).toBe(0);
			expect(row).toMatchObject({ comment: 'Mine', syncedAt: t });
		});

		it('a comment that an old version dropped on the server is sent there again', async () => {
			const { row } = await after('Mine', { comment: null });
			expect(row).toMatchObject({ comment: 'Mine', syncedAt: null, serverKnown: true });
		});
	});

	it('a deleted session stays away, unless a solve in it lives', async () => {
		const session = await createSession(db, '333', 'Two');
		const make = () =>
			saveSolve(db, {
				eventId: '333',
				sessionId: session.id,
				timeMs: 9000,
				penalty: 'none',
				scramble: 'R'
			});
		const a = await make();
		await client(happyServer()).c.run();
		await deleteSession(db, session);
		const visible = async () => (await listSessions(db, '333')).map((s) => s.name);

		// The pull still has the solve: the delete was not sent yet, then that it was not heard of.
		const again: PulledSolve = { ...a, source: 'timer', syncedAt: t };
		await client(happyServer([again])).c.pull();
		expect(await visible()).toEqual([]);
		await client(happyServer()).c.run();
		expect(await visible()).toEqual([]);
		expect(await db.solves.get(a.clientId)).toMatchObject({ deleted: true, serverKnown: false });

		// Another device had one more there, which must not be lost or hidden.
		const other = { ...again, clientId: '33333333-3333-4333-8333-333333333333' };
		await client(happyServer([other])).c.pull();
		expect(await visible()).toEqual(['Two']);
	});
});

describe('errors', () => {
	it('backs off exponentially on 429 up to 5 minutes, then recovers', async () => {
		await addSolves(1);
		let limited = true;
		const { c, calls } = client((path, body) =>
			limited ? { status: 429, json: { error: 'hourly_limit' } } : happyServer()(path, body)
		);
		await c.run();
		expect(c.status).toBe('paused');
		expect(c.backoffMs).toBe(MIN_BACKOFF_MS);
		expect(c.nextAllowedAt).toBe(t + MIN_BACKOFF_MS);

		await c.run();
		expect(calls).toHaveLength(1);

		for (let i = 0; i < 10; i++) {
			t = c.nextAllowedAt;
			await c.run();
		}
		expect(c.backoffMs).toBe(MAX_BACKOFF_MS);

		limited = false;
		t = c.nextAllowedAt;
		await c.run();
		expect(c.status).toBe('idle');
		expect(c.backoffMs).toBe(0);
	});

	it('honours retry-after', async () => {
		await addSolves(1);
		const { c } = client(() => ({
			status: 429,
			json: { error: 'hourly_limit' },
			headers: { 'retry-after': '600' }
		}));
		await c.run();
		expect(c.nextAllowedAt).toBe(t + MAX_BACKOFF_MS);
	});

	it('stops on 401 and never calls again', async () => {
		await addSolves(1);
		const statuses: string[] = [];
		const { c, calls } = client(() => ({ status: 401, json: { error: 'unauthorized' } }), {
			onStatus: (s) => statuses.push(s)
		});
		await c.run();
		await c.run();
		expect(c.status).toBe('stopped');
		expect(calls).toHaveLength(1);
		expect(statuses).toEqual(['syncing', 'stopped']);
	});

	it('names its account on every request and stops when another one is logged in', async () => {
		const users: (string | null)[] = [];
		const wrap = (handler: Handler): typeof fetch => {
			const f = mockFetch(handler).fn;
			return (input, init) => {
				users.push(new Headers(init?.headers).get(USER_HEADER));
				return f(input, init);
			};
		};
		const [a] = await addSolves(1);
		await new SyncClient({ db, userId: 'u1', now, fetch: wrap(happyServer()) }).run();
		await deleteSolve(db, a.clientId);
		await new SyncClient({ db, userId: 'u1', now, fetch: wrap(happyServer()) }).run();
		// Push, pull, deletions; then delete, pull, deletions.
		expect(users).toEqual(Array(6).fill('u1'));

		await addSolves(1);
		users.length = 0;
		const c = new SyncClient({ db, userId: 'u1', now, fetch: wrap(() => ({ status: 409 })) });
		await c.run();
		await c.reconnect();
		expect(c.status).toBe('stopped');
		expect(users).toHaveLength(1);
		expect(await db.solves.filter((s) => s.syncedAt === null).count()).toBe(1);
	});

	it('network errors pause without throwing', async () => {
		await addSolves(1);
		const c = new SyncClient({
			db,
			userId: 'u1',
			now,
			fetch: (() => Promise.reject(new TypeError('offline'))) as typeof fetch
		});
		await expect(c.run()).resolves.toBeUndefined();
		expect(c.status).toBe('paused');
	});

	it('shares one run between overlapping calls', async () => {
		await addSolves(1);
		const { c, calls } = client(happyServer());
		await Promise.all([c.run(), c.run()]);
		expect(calls.filter((x) => x.path === '/api/solves/sync')).toHaveLength(1);
	});
});

describe('pull', () => {
	const remote = (clientId: string, extra: Partial<PulledSolve> = {}): PulledSolve => ({
		clientId,
		eventId: '222',
		sessionId: null,
		timeMs: 4000,
		penalty: 'none',
		inspectionMs: null,
		scramble: 'U',
		source: 'timer',
		createdAt: 1_700_000_000_000,
		syncedAt: 1_700_000_100_000,
		...extra
	});

	it('pages with the cursor, merges new solves and saves the cursor', async () => {
		const pages = [
			{
				solves: [remote('11111111-1111-4111-8111-111111111111')],
				next: { since: 1_700_000_100_000, afterId: 7 }
			},
			{
				solves: [
					remote('22222222-2222-4222-8222-222222222222', {
						sessionId: 'abc',
						syncedAt: 1_700_000_200_000
					})
				],
				next: null
			}
		];
		const onChange = vi.fn();
		const { c, calls, storage } = client(
			() => ({ json: pages.shift() ?? { solves: [], next: null } }),
			{ onChange }
		);
		expect(await c.pull()).toBe(2);
		expect(calls.map((x) => x.path)).toEqual([
			'/api/solves?since=0&afterId=0&limit=500',
			'/api/solves?since=1700000100000&afterId=7&limit=500'
		]);
		expect(JSON.parse(storage.m.get(cursorKey('u1'))!)).toEqual({
			since: 1_700_000_200_000,
			afterId: 0
		});
		expect(onChange).toHaveBeenCalledOnce();
		const a = await db.solves.get('11111111-1111-4111-8111-111111111111');
		expect(a).toMatchObject({
			sessionId: defaultSessionId('222'),
			serverKnown: true,
			deleted: false
		});
		expect(await db.sessions.get(defaultSessionId('222'))).toMatchObject({ name: 'Session 1' });
		expect(await db.sessions.get('abc')).toMatchObject({ name: 'Synced session', eventId: '222' });

		await c.pull();
		expect(calls.at(-1)?.path).toBe('/api/solves?since=1700000200000&afterId=0&limit=500');
	});

	it('does not clobber unsynced local edits or local deletes', async () => {
		const [a, b, d] = await addSolves(3);
		const { c } = client(happyServer());
		await c.run();
		await updateSolve(db, a.clientId, { penalty: 'plus2' });
		await deleteSolve(db, b.clientId);

		const server = [
			remote(a.clientId, { eventId: '333', timeMs: 99_999 }),
			remote(b.clientId, { eventId: '333', timeMs: 99_999 }),
			remote(d.clientId, { eventId: '333', timeMs: 12_345 }),
			remote(d.clientId, { eventId: '333', timeMs: 12_345 })
		];
		const p = client(() => ({ json: { solves: server, next: null } }));
		expect(await p.c.pull()).toBe(1);
		expect(await db.solves.get(a.clientId)).toMatchObject({
			penalty: 'plus2',
			timeMs: a.timeMs,
			syncedAt: null
		});
		expect(await db.solves.get(b.clientId)).toMatchObject({ deleted: true });
		expect(await db.solves.get(d.clientId)).toMatchObject({ timeMs: 12_345 });
	});

	it('ignores its own pushed solves coming back', async () => {
		const [a] = await addSolves(1);
		await updateSolve(db, a.clientId, { penalty: 'dnf', timeMs: 0 });
		const onChange = vi.fn();
		const { c } = client(
			happyServer([remote(a.clientId, { eventId: '333', timeMs: 1, penalty: 'dnf' })]),
			{
				onChange
			}
		);
		await c.run();
		expect(onChange).not.toHaveBeenCalled();
		expect((await db.solves.get(a.clientId))?.timeMs).toBe(0);
	});

	it('restarts from zero when the stored cursor is unreadable', async () => {
		const { c, calls, storage } = client(() => EMPTY_PULL);
		storage.setItem(cursorKey('u1'), '{bad');
		await c.pull();
		expect(calls[0].path).toBe('/api/solves?since=0&afterId=0&limit=500');
	});
});

describe('a single too-dense solve', () => {
	it('does not loop forever', async () => {
		await addSolves(1);
		const { c, calls } = client(() => ({ status: 429, json: { error: 'too_fast' } }));
		await c.run();
		expect(calls).toHaveLength(1);
		expect(c.status).toBe('paused');
	});
});

describe('deletions', () => {
	const T = 1_700_000_500_000;
	const path = (since = 0, afterId = 0) =>
		`/api/solves/deletions?since=${since}&afterId=${afterId}&limit=500`;

	it('runs push, pull, then deletions and removes synced solves for real', async () => {
		const [a, b] = await addSolves(2);
		const onChange = vi.fn();
		let gone: string[] = [];
		const server = happyServer();
		const { c, calls, storage } = client(
			(p, body) =>
				p.startsWith('/api/solves/deletions?')
					? { json: { clientIds: gone, next: null, lastDeletedAt: gone.length ? T : null } }
					: server(p, body),
			{ onChange }
		);
		await c.run();
		expect(calls.map((x) => x.path.split('?')[0])).toEqual([
			'/api/solves/sync',
			'/api/solves',
			'/api/solves/deletions'
		]);
		expect(onChange).not.toHaveBeenCalled();

		gone = [a.clientId, '99999999-9999-4999-8999-999999999999'];
		await c.run();
		expect(await db.solves.get(a.clientId)).toBeUndefined();
		expect(await db.solves.get(b.clientId)).toBeDefined();
		expect(onChange).toHaveBeenCalledOnce();
		expect(JSON.parse(storage.m.get(deletionCursorKey('u1'))!)).toEqual({ since: T, afterId: 0 });

		// The same tombstone again changes nothing.
		await c.run();
		expect(calls.at(-1)?.path).toBe(path(T));
		expect(onChange).toHaveBeenCalledOnce();
	});

	it('keeps unsynced changes, refused solves and solves deleted here (for Undo)', async () => {
		const [edited, refused, deletedHere] = await addSolves(3);
		await db.solves.update(refused.clientId, { syncedAt: -1 });
		await db.solves.update(deletedHere.clientId, { deleted: true, syncedAt: t });
		const ids = [edited, refused, deletedHere].map((s) => s.clientId);
		const { c } = client(() => ({ json: { clientIds: ids, next: null, lastDeletedAt: T } }));
		expect(await c.pullDeletions()).toBe(0);
		expect(await db.solves.count()).toBe(3);
	});

	it('pages with its own cursor', async () => {
		const pages = [
			{ clientIds: [], next: { since: T, afterId: 9 }, lastDeletedAt: T },
			{ clientIds: [], next: null, lastDeletedAt: null }
		];
		const { c, calls, storage } = client(() => ({ json: pages.shift() }));
		storage.setItem(cursorKey('u1'), JSON.stringify({ since: 5, afterId: 5 }));
		await c.pullDeletions();
		expect(calls.map((x) => x.path)).toEqual([path(), path(T, 9)]);
		expect(JSON.parse(storage.m.get(deletionCursorKey('u1'))!)).toEqual({ since: T, afterId: 0 });
		expect(JSON.parse(storage.m.get(cursorKey('u1'))!)).toEqual({ since: 5, afterId: 5 });
	});

	it('a 404 from an older server does not break the sync; other errors pause it', async () => {
		const { c, storage } = client(happyServer());
		await c.run();
		expect(c.status).toBe('idle');
		expect(storage.m.has(deletionCursorKey('u1'))).toBe(false);

		const failing = client((p) =>
			p.startsWith('/api/solves/deletions?')
				? { status: 500 }
				: { json: { solves: [], next: null } }
		);
		await failing.c.run();
		expect(failing.c.status).toBe('paused');
	});

	const pulled = (clientId: string): PulledSolve => ({
		clientId,
		eventId: '333',
		sessionId: null,
		timeMs: 10_000,
		penalty: 'none',
		inspectionMs: null,
		scramble: 'R',
		source: 'timer',
		createdAt: 1_700_000_000_000,
		syncedAt: T
	});

	it('brings back a solve deleted here once another device restored it', async () => {
		const [a] = await addSolves(1);
		await client(happyServer()).c.run();
		await deleteSolve(db, a.clientId);
		await client(happyServer()).c.run();
		expect(await db.solves.get(a.clientId)).toMatchObject({ deleted: true, serverKnown: false });

		expect(await client(happyServer([pulled(a.clientId)])).c.pull()).toBe(1);
		expect(await db.solves.get(a.clientId)).toMatchObject({
			deleted: false,
			serverKnown: true,
			syncedAt: T
		});
	});

	it('re-sends a delete the server never heard of', async () => {
		const [a] = await addSolves(1);
		// The push arrived but its answer was lost, then the user deleted the solve.
		await deleteSolve(db, a.clientId);
		const { c, calls } = client(happyServer([pulled(a.clientId)]));
		await c.run();
		expect(calls.some((x) => x.path === '/api/solves/delete')).toBe(false);
		await c.run();
		expect(calls.find((x) => x.path === '/api/solves/delete')?.body).toEqual({
			clientIds: [a.clientId]
		});
		expect(await db.solves.get(a.clientId)).toMatchObject({ deleted: true, serverKnown: false });
	});

	it('sends a delete made while the first push was in flight', async () => {
		const [a] = await addSolves(1);
		const server = happyServer();
		const calls: string[] = [];
		let raced = false;
		const c = new SyncClient({
			db,
			userId: 'u1',
			now,
			fetch: (async (input: string, init?: RequestInit) => {
				calls.push(input.split('?')[0]);
				if (input === '/api/solves/sync' && !raced) {
					raced = true;
					await deleteSolve(db, a.clientId);
				}
				const r = server(input, init?.body ? JSON.parse(String(init.body)) : undefined);
				return new Response(JSON.stringify(r.json ?? {}), {
					status: r.status ?? 200
				});
			}) as unknown as typeof fetch
		});
		await c.run();
		expect(calls).not.toContain('/api/solves/delete');
		await c.run();
		expect(calls).toContain('/api/solves/delete');
	});
});

describe('reconnect', () => {
	it('clears a network backoff and runs at once', async () => {
		await addSolves(1);
		let offline = true;
		const f = mockFetch(happyServer());
		const c = new SyncClient({
			db,
			userId: 'u1',
			now,
			fetch: ((...args: Parameters<typeof fetch>) =>
				offline ? Promise.reject(new TypeError('Failed to fetch')) : f.fn(...args)) as typeof fetch
		});
		await c.run();
		expect(c.nextAllowedAt).toBe(t + MIN_BACKOFF_MS);
		offline = false;
		await c.run();
		expect(f.calls).toHaveLength(0);
		await c.reconnect();
		expect(c.status).toBe('idle');
		expect(c.backoffMs).toBe(0);
		expect(f.calls[0].path).toBe('/api/solves/sync');
	});

	it.each([
		{ status: 429, headers: { 'retry-after': '60' }, wait: 60_000 },
		{ status: 503, headers: undefined, wait: MIN_BACKOFF_MS }
	])('keeps the wait after a $status', async ({ status, headers, wait }) => {
		await addSolves(1);
		const { c, calls } = client(() => ({ status, headers }));
		await c.run();
		await c.reconnect();
		expect(calls).toHaveLength(1);
		expect(c.nextAllowedAt).toBe(t + wait);
	});

	it('keeps the server wait when a lost connection came before it', async () => {
		await addSolves(1);
		let answer = () => Promise.reject<Response>(new TypeError('offline'));
		const c = new SyncClient({ db, userId: 'u1', now, fetch: () => answer() });
		await c.run();
		t = c.nextAllowedAt;
		answer = () => Promise.resolve(new Response('{}', { status: 503 }));
		await c.run();
		const until = c.nextAllowedAt;
		expect(until).toBeGreaterThan(t);
		await c.reconnect();
		expect(c.nextAllowedAt).toBe(until);
	});

	it('waits for a run that is about to fail, then runs again', async () => {
		await addSolves(1);
		const f = mockFetch(happyServer());
		let fail: (e: Error) => void = () => {};
		let first = true;
		let started = () => {};
		const inFlight = new Promise<void>((r) => (started = r));
		const c = new SyncClient({
			db,
			userId: 'u1',
			now,
			fetch: ((...args: Parameters<typeof fetch>) => {
				if (!first) return f.fn(...args);
				first = false;
				started();
				return new Promise((_, reject) => (fail = reject));
			}) as typeof fetch
		});
		void c.run();
		await inFlight;
		const back = c.reconnect();
		fail(new TypeError('network changed'));
		await back;
		expect(c.status).toBe('idle');
	});

	it('a client stopped mid-run stays stopped', async () => {
		await addSolves(1);
		const statuses: string[] = [];
		const { c } = client(happyServer(), { onStatus: (s) => statuses.push(s) });
		const running = c.run();
		c.stop();
		await running;
		await c.reconnect();
		expect(c.status).toBe('stopped');
		expect(statuses).toEqual(['syncing', 'stopped']);
	});
});

describe('SyncScheduler', () => {
	const target = () => {
		const listeners: Record<string, () => void> = {};
		return {
			listeners,
			addEventListener: (k: string, f: () => void) => (listeners[k] = f),
			removeEventListener: (k: string, f: () => void) => {
				if (listeners[k] === f) delete listeners[k];
			}
		};
	};
	let win: ReturnType<typeof target>;
	let doc: ReturnType<typeof target> & { visibilityState: string };
	let nav: { onLine: boolean };

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
		win = target();
		doc = { ...target(), visibilityState: 'visible' };
		nav = { onLine: true };
		vi.stubGlobal('window', win);
		vi.stubGlobal('document', doc);
		vi.stubGlobal('navigator', nav);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	function scheduler() {
		const run = vi.fn(() => Promise.resolve());
		const reconnect = vi.fn(() => Promise.resolve());
		const stop = vi.fn();
		const s = new SyncScheduler({ run, reconnect, stop } as unknown as SyncClient);
		return { s, run, reconnect, stop };
	}

	it('runs on start, online, debounced changes and every minute while visible', () => {
		const { s, run, reconnect, stop } = scheduler();
		s.start();
		expect(run).toHaveBeenCalledTimes(1);
		win.listeners.online();
		expect(reconnect).toHaveBeenCalledTimes(1);
		s.schedule();
		s.schedule();
		vi.advanceTimersByTime(1999);
		expect(run).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		expect(run).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(60_000 - 2000);
		expect(run).toHaveBeenCalledTimes(3);
		doc.visibilityState = 'hidden';
		vi.advanceTimersByTime(60_000);
		expect(run).toHaveBeenCalledTimes(3);

		s.schedule();
		s.stop();
		vi.advanceTimersByTime(120_000);
		expect(run).toHaveBeenCalledTimes(3);
		expect(stop).toHaveBeenCalled();
		expect(win.listeners).toEqual({});
		expect(doc.listeners).toEqual({});
	});

	it('runs when the page becomes visible again, not when it is hidden', () => {
		const { s, run } = scheduler();
		s.start();
		doc.visibilityState = 'hidden';
		doc.listeners.visibilitychange();
		expect(run).toHaveBeenCalledTimes(1);
		doc.visibilityState = 'visible';
		doc.listeners.visibilitychange();
		expect(run).toHaveBeenCalledTimes(2);
		s.stop();
	});

	it('sends nothing and raises no backoff while offline', () => {
		nav.onLine = false;
		const { c, calls } = client(happyServer());
		const s = new SyncScheduler(c);
		s.start();
		s.schedule();
		vi.advanceTimersByTime(5 * 60_000);
		doc.listeners.visibilitychange();
		expect(calls).toHaveLength(0);
		expect(c.status).toBe('idle');
		expect(c.backoffMs).toBe(0);
		s.stop();
	});
});
