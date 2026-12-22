import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	SlowCubersDb,
	defaultSessionId,
	deleteSolve,
	saveSolve,
	updateSolve
} from '#lib/timer/db.ts';
import {
	BATCH,
	MAX_BACKOFF_MS,
	MIN_BACKOFF_MS,
	SyncClient,
	SyncScheduler,
	cursorKey,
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

/** Accepts every pushed solve; pull returns `pulled` once. */
function happyServer(pulled: PulledSolve[] = []) {
	let served = false;
	return (path: string, body: unknown) => {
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
				: { json: { solves: [], next: null } }
		);
		await c.run();
		expect((calls[0].body as { solves: { timeMs: number }[] }).solves[0].timeMs).toBe(1);
		expect((await db.solves.get(a.clientId))?.syncedAt).toBe(t);
	});

	it('deletes synced solves on the server and re-sends edited ones', async () => {
		const [a, b] = await addSolves(2);
		const { c, calls } = client(happyServer());
		await c.run();

		await deleteSolve(db, a.clientId);
		await updateSolve(db, b.clientId, { penalty: 'plus2' });
		calls.length = 0;
		await c.run();
		expect(calls[0]).toEqual({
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
		expect(calls.filter((x) => x.path !== '/api/solves?since=0&afterId=0&limit=500')).toEqual([]);
		expect((await db.solves.get('legacy-1'))?.syncedAt).toBe(-1);
	});

	it('halves the batch on too_fast and keeps refused solves local on 400', async () => {
		await addSolves(4);
		const sizes: number[] = [];
		const { c } = client((path, body) => {
			if (path !== '/api/solves/sync') return { json: { solves: [], next: null } };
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
			return { json: { solves: [], next: null } };
		});
		await c.run();
		await new Promise((r) => setTimeout(r, 10));
		expect((await db.solves.get(a.clientId))?.syncedAt).toBeNull();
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
		const { c, calls, storage } = client(() => ({ json: { solves: [], next: null } }));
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

describe('SyncScheduler', () => {
	beforeEach(() =>
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
	);
	afterEach(() => vi.useRealTimers());

	it('runs on start, online, debounced changes and every minute while visible', () => {
		const run = vi.fn(() => Promise.resolve());
		const stop = vi.fn();
		const s = new SyncScheduler({ run, stop } as unknown as SyncClient);
		const listeners: Record<string, () => void> = {};
		vi.stubGlobal('window', {
			addEventListener: (k: string, f: () => void) => (listeners[k] = f),
			removeEventListener: (k: string) => delete listeners[k]
		});
		vi.stubGlobal('document', { visibilityState: 'visible' });

		s.start();
		expect(run).toHaveBeenCalledTimes(1);
		listeners.online();
		expect(run).toHaveBeenCalledTimes(2);
		s.schedule();
		s.schedule();
		vi.advanceTimersByTime(1999);
		expect(run).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(1);
		expect(run).toHaveBeenCalledTimes(3);
		vi.advanceTimersByTime(60_000 - 2000);
		expect(run).toHaveBeenCalledTimes(4);
		(document as { visibilityState: string }).visibilityState = 'hidden';
		vi.advanceTimersByTime(60_000);
		expect(run).toHaveBeenCalledTimes(4);

		s.stop();
		expect(stop).toHaveBeenCalled();
		expect(listeners.online).toBeUndefined();
		vi.unstubAllGlobals();
	});
});
