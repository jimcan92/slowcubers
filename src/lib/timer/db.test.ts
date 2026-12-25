import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	LEGACY_KEY,
	SlowCubersDb,
	createSession,
	defaultSessionId,
	deleteSolve,
	ensureDefaultSession,
	listOtherSolves,
	listSessions,
	listSolves,
	migrateLegacy,
	renameSession,
	restoreSolve,
	saveSolve,
	updateSolve
} from './db.ts';

function memoryStorage(init: Record<string, string> = {}) {
	const data = new Map(Object.entries(init));
	return {
		getItem: (k: string) => data.get(k) ?? null,
		removeItem: (k: string) => void data.delete(k),
		has: (k: string) => data.has(k)
	};
}

let db: SlowCubersDb;
let n = 0;

beforeEach(async () => {
	db = new SlowCubersDb(`test-${++n}`);
	await db.open();
});

afterEach(async () => {
	await db.delete();
});

const base = {
	eventId: '333',
	sessionId: defaultSessionId('333'),
	penalty: 'none' as const,
	scramble: "R U R'"
};

describe('solves', () => {
	it('saves, lists in order, updates and soft-deletes', async () => {
		const a = await saveSolve(db, { ...base, timeMs: 12_345.6, createdAt: 2 });
		const b = await saveSolve(db, { ...base, timeMs: 9_000, createdAt: 1, inspectionMs: 8000 });
		await saveSolve(db, { ...base, eventId: '222', timeMs: 3000 });
		await saveSolve(db, { ...base, sessionId: 'other', timeMs: 3000 });

		expect(a).toMatchObject({
			timeMs: 12_346,
			source: 'timer',
			syncedAt: null,
			deleted: false,
			inspectionMs: null
		});
		expect(a.clientId).toMatch(/^[0-9a-f-]{36}$/);

		let list = await listSolves(db, '333', base.sessionId);
		expect(list.map((s) => s.clientId)).toEqual([b.clientId, a.clientId]);

		const updated = await updateSolve(db, a.clientId, { penalty: 'plus2' });
		expect(updated?.penalty).toBe('plus2');

		await deleteSolve(db, b.clientId);
		list = await listSolves(db, '333', base.sessionId);
		expect(list.map((s) => s.clientId)).toEqual([a.clientId]);
		expect((await db.solves.get(b.clientId))?.deleted).toBe(true);

		await restoreSolve(db, b.clientId);
		expect(await listSolves(db, '333', base.sessionId)).toHaveLength(2);
	});

	it('keeps a DNF without a time a DNF, until it gets one', async () => {
		// 1 is what comes back from the server.
		for (const timeMs of [0, 1]) {
			const { clientId } = await saveSolve(db, { ...base, timeMs, penalty: 'dnf' });
			for (const penalty of ['none', 'plus2'] as const) {
				expect(await updateSolve(db, clientId, { penalty })).toMatchObject({
					timeMs,
					penalty: 'dnf'
				});
			}
			await updateSolve(db, clientId, { timeMs: 9000 });
			expect((await updateSolve(db, clientId, { penalty: 'plus2' }))?.penalty).toBe('plus2');
		}
	});

	it('gives FMC no +2, only a DNF', async () => {
		const { clientId } = await saveSolve(db, { ...base, eventId: '333fm', timeMs: 2800 });
		expect((await updateSolve(db, clientId, { penalty: 'plus2' }))?.penalty).toBe('none');
		expect((await updateSolve(db, clientId, { penalty: 'dnf' }))?.penalty).toBe('dnf');
		expect((await updateSolve(db, clientId, { penalty: 'none' }))?.penalty).toBe('none');
	});

	it('lists the solves of the other sessions of an event only', async () => {
		await saveSolve(db, { ...base, timeMs: 1000 });
		await saveSolve(db, { ...base, eventId: '222', sessionId: 'x', timeMs: 2000 });
		await saveSolve(db, { ...base, sessionId: 'b', timeMs: 4000, createdAt: 2 });
		await saveSolve(db, { ...base, sessionId: 'b', timeMs: 3000, createdAt: 1 });
		const gone = await saveSolve(db, { ...base, sessionId: 'b', timeMs: 5000 });
		await deleteSolve(db, gone.clientId);
		const others = await listOtherSolves(db, '333', base.sessionId);
		expect(others.map((s) => s.timeMs)).toEqual([3000, 4000]);
	});

	it('saving a solve takes well under 50 ms (median)', async () => {
		const times: number[] = [];
		for (let i = 0; i < 31; i++) {
			const t0 = performance.now();
			await saveSolve(db, { ...base, timeMs: 10_000 + i });
			times.push(performance.now() - t0);
		}
		times.sort((x, y) => x - y);
		expect(times[15]).toBeLessThan(50);
	});
});

describe('sessions', () => {
	it('creates the default session once, creates and renames others', async () => {
		const d1 = await ensureDefaultSession(db, '333');
		const d2 = await ensureDefaultSession(db, '333');
		expect(d1).toEqual(d2);
		expect(d1.name).toBe('Session 1');

		const s = await createSession(db, '333', '  OH practice ');
		expect(s.name).toBe('OH practice');
		const blank = await createSession(db, '333', '   ');
		expect(blank.name).toBe('Session');
		await createSession(db, '222', 'Two');

		await renameSession(db, s.id, 'Renamed');
		await renameSession(db, blank.id, '');
		const list = await listSessions(db, '333');
		expect(list.map((x) => x.name).sort()).toEqual(['Renamed', 'Session', 'Session 1']);
	});
});

describe('legacy migration', () => {
	it('moves old localStorage solves into IndexedDB and removes the key', async () => {
		const old = [
			{ id: 'old-1', event: '333', scramble: 'R', ms: 10_000, penalty: '+2', at: 100 },
			{ id: 'old-2', event: '333', scramble: 'U', ms: 11_000, penalty: 'dnf', at: 200 },
			{ event: '222', ms: 3000, penalty: 'none' },
			{ event: '333', penalty: 'none' }
		];
		const storage = memoryStorage({ [LEGACY_KEY]: JSON.stringify(old) });

		expect(await migrateLegacy(db, storage)).toBe(3);
		expect(storage.has(LEGACY_KEY)).toBe(false);

		const list = await listSolves(db, '333', defaultSessionId('333'));
		expect(list.map((s) => [s.clientId, s.penalty, s.timeMs])).toEqual([
			['old-1', 'plus2', 10_000],
			['old-2', 'dnf', 11_000]
		]);
		const two = await listSolves(db, '222', defaultSessionId('222'));
		expect(two).toHaveLength(1);
		expect(two[0].scramble).toBe('');
		expect(await listSessions(db, '222')).toHaveLength(1);

		expect(await migrateLegacy(db, storage)).toBe(0);
	});

	it('drops unreadable legacy data', async () => {
		const storage = memoryStorage({ [LEGACY_KEY]: '{not json' });
		expect(await migrateLegacy(db, storage)).toBe(0);
		expect(storage.has(LEGACY_KEY)).toBe(false);
		const obj = memoryStorage({ [LEGACY_KEY]: '{"a":1}' });
		expect(await migrateLegacy(db, obj)).toBe(0);
	});
});
