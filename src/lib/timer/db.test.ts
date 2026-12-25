import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	LEGACY_KEY,
	SlowCubersDb,
	cleanComment,
	clearSession,
	createSession,
	defaultSessionId,
	deleteSession,
	deleteSolve,
	ensureDefaultSession,
	listOtherSolves,
	listSessions,
	listSolves,
	mergeSession,
	migrateLegacy,
	moveSolves,
	renameSession,
	restoreSolve,
	restoreSolves,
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
	// Tests are quicker than people: without this, sessions share a millisecond and have no order.
	let ms = Date.now();
	vi.spyOn(Date, 'now').mockImplementation(() => ++ms);
	db = new SlowCubersDb(`test-${++n}`);
	await db.open();
});

afterEach(() => void vi.restoreAllMocks());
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

describe('changes of a whole session', () => {
	const DEFAULT = { id: base.sessionId, eventId: '333' };
	const names = async () => (await listSessions(db, '333')).map((s) => s.name);
	const times = async (id: string) => (await listSolves(db, '333', id)).map((s) => s.timeMs);

	/** Synced solves of 1, 2 and 3 s in the default session, the last one deleted; "Two" is empty. */
	async function setup() {
		await ensureDefaultSession(db, '333');
		const two = await createSession(db, '333', 'Two');
		const solves = [];
		for (const s of [1, 2, 3])
			solves.push(await saveSolve(db, { ...base, timeMs: s * 1000, createdAt: s }));
		await db.solves.toCollection().modify({ syncedAt: 5, serverKnown: true });
		await db.solves.update(solves[2].clientId, { deleted: true, serverKnown: false });
		return { two, solves, ids: solves.map((s) => s.clientId) };
	}

	it('clears a session for the sync too, and Undo brings only those solves back', async () => {
		const { ids } = await setup();
		const cleared = await clearSession(db, DEFAULT);
		expect(cleared).toEqual(ids.slice(0, 2));
		expect(await times(DEFAULT.id)).toEqual([]);
		expect(await db.solves.get(ids[0])).toMatchObject({
			deleted: true,
			syncedAt: null,
			serverKnown: true
		});
		expect((await db.solves.get(ids[2]))?.syncedAt).toBe(5);
		expect(await restoreSolves(db, cleared)).toBe(2);
		expect(await times(DEFAULT.id)).toEqual([1000, 2000]);
	});

	it('merges a session away, and moves back what is still there', async () => {
		const { two, ids } = await setup();
		await saveSolve(db, { ...base, sessionId: two.id, timeMs: 9000, createdAt: 9 });
		const three = await createSession(db, '333', 'Three');
		const moved = await mergeSession(db, two, DEFAULT.id);
		expect(moved).toHaveLength(1);
		expect(await names()).toEqual(['Session 1', 'Three']);
		expect(await times(DEFAULT.id)).toEqual([1000, 2000, 9000]);
		expect((await db.solves.get(moved[0]))?.syncedAt).toBeNull();
		expect((await db.solves.get(ids[0]))?.syncedAt).toBe(5);

		expect(await moveSolves(db, moved, DEFAULT.id, two.id)).toBe(1);
		expect(await names()).toEqual(['Session 1', 'Two', 'Three']);
		expect(await times(two.id)).toEqual([9000]);

		await mergeSession(db, two, DEFAULT.id);
		await moveSolves(db, moved, DEFAULT.id, three.id);
		await moveSolves(db, moved, DEFAULT.id, two.id);
		expect(await times(three.id)).toEqual([9000]);
	});

	it('takes deleted solves along, so their own Undo still works, without telling the server', async () => {
		const { two, ids } = await setup();
		await mergeSession(db, DEFAULT, two.id);
		expect(await names()).toEqual(['Session 1', 'Two']);
		expect(await db.solves.get(ids[2])).toMatchObject({ sessionId: two.id, syncedAt: 5 });
		await restoreSolve(db, ids[2]);
		expect(await times(two.id)).toEqual([1000, 2000, 3000]);
	});

	it('deletes a session, never the default one', async () => {
		const { two } = await setup();
		await expect(deleteSession(db, DEFAULT)).rejects.toThrow(/default/);
		const { clientId } = await saveSolve(db, { ...base, sessionId: two.id, timeMs: 9000 });
		expect(await deleteSession(db, two)).toEqual([clientId]);
		expect(await names()).toEqual(['Session 1']);
		await restoreSolve(db, clientId);
		expect(await names()).toEqual(['Session 1', 'Two']);
	});

	it('a solve saved into a session that another tab deleted brings it back', async () => {
		const { two } = await setup();
		await deleteSession(db, two);
		await saveSolve(db, { ...base, sessionId: two.id, timeMs: 9000 });
		expect(await names()).toEqual(['Session 1', 'Two']);
		expect(await times(two.id)).toEqual([9000]);
	});

	it('leaves hidden solves of another account alone', async () => {
		const { two, ids } = await setup();
		db.shows = (row) => !('clientId' in row) || row.clientId !== ids[0];
		await mergeSession(db, DEFAULT, two.id);
		expect((await db.solves.get(ids[0]))?.sessionId).toBe(DEFAULT.id);
		expect(await times(two.id)).toEqual([2000]);
	});
});

it('comments are trimmed, cut and free of what the database cannot take', () => {
	expect(cleanComment(undefined)).toBe('');
	expect(cleanComment('  +2 on a\0 J perm \n')).toBe('+2 on a J perm');
	expect(cleanComment('x'.repeat(199) + ' yz')).toBe('x'.repeat(199));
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
