import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cursorKey, deletionCursorKey } from '#lib/sync/client.ts';
import { claimSolves, memberDbName, openMemberDb, openSharedDb } from './accounts.ts';
import {
	SlowCubersDb,
	createSession,
	defaultSessionId,
	deleteSession,
	ensureDefaultSession,
	listSessions,
	listSolves,
	renameSession,
	saveSolve,
	updateSolve,
	type StoredSolve
} from './db.ts';

function memoryStorage(init: Record<string, string> = {}) {
	const m = new Map(Object.entries(init));
	return {
		get length() {
			return m.size;
		},
		key: (i: number) => [...m.keys()][i] ?? null,
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k)
	};
}

const oldCursors = (...ids: string[]) =>
	memoryStorage(Object.fromEntries(ids.map((id) => [`slowcubers:pull-cursor:${id}`, '{}'])));

const S333 = defaultSessionId('333');
const base = {
	eventId: '333',
	sessionId: S333,
	timeMs: 10_000,
	penalty: 'none',
	scramble: 'R'
} as const;

let n = 0;
let name: string;
let a: string;
let b: string;
const dbs: SlowCubersDb[] = [];
const track = (db: SlowCubersDb) => (dbs.push(db), db);
const shared = (storage = memoryStorage()) => track(openSharedDb(storage, name));
const member = (id: string, storage = memoryStorage()) => track(openMemberDb(id, storage));
const ids = async (db: SlowCubersDb) => (await db.solves.toArray()).map((s) => s.clientId).sort();

beforeEach(() => {
	name = `shared-${++n}`;
	a = `a${n}`;
	b = `b${n}`;
});

afterEach(async () => {
	vi.restoreAllMocks();
	for (const db of dbs.splice(0)) await db.delete();
});

/** What the older version left: rows without a mark. */
async function oldRows(rows: Record<string, Partial<StoredSolve>>) {
	const old = track(new SlowCubersDb(name));
	await ensureDefaultSession(old, '333');
	for (const [clientId, row] of Object.entries(rows)) {
		await saveSolve(old, { ...base, clientId });
		await old.solves.update(clientId, row);
	}
	old.close();
}

describe('claimSolves', () => {
	it('moves logged-out solves with their sessions, and is repeatable', async () => {
		const from = shared();
		await ensureDefaultSession(from, '333');
		const oh = await createSession(from, '333', 'Slow day');
		const s1 = await saveSolve(from, base);
		const s2 = await saveSolve(from, { ...base, sessionId: oh.id });
		const to = member(a);
		await ensureDefaultSession(to, '333');
		await renameSession(to, S333, 'Main');

		expect(await claimSolves(from, to, a, memoryStorage())).toBe(2);
		expect(await ids(to)).toEqual([s1.clientId, s2.clientId].sort());
		expect((await to.solves.toArray()).every((s) => s.syncedAt === null && !('guest' in s))).toBe(
			true
		);
		expect((await listSessions(to, '333')).map((s) => s.name).sort()).toEqual(['Main', 'Slow day']);
		expect(await from.solves.count()).toBe(0);
		expect(await from.sessions.count()).toBe(0);
		expect(await claimSolves(from, to, a, memoryStorage())).toBe(0);
		expect(await to.solves.count()).toBe(2);
	});

	it('keeps the row the member already has', async () => {
		const from = shared();
		const s = await saveSolve(from, base);
		const to = member(a);
		await saveSolve(to, { ...base, clientId: s.clientId, penalty: 'dnf' });
		await claimSolves(from, to, a, memoryStorage());
		expect((await to.solves.get(s.clientId))?.penalty).toBe('dnf');
		expect(await from.solves.count()).toBe(0);
	});

	it('leaves the shared rows when the copy fails, and finishes after a crash in between', async () => {
		const from = shared();
		const s = await saveSolve(from, base);
		const to = member(a);
		const fail = vi.spyOn(to.solves, 'bulkAdd').mockRejectedValueOnce(new Error('full'));
		await expect(claimSolves(from, to, a, memoryStorage())).rejects.toThrow();
		expect(fail).toHaveBeenCalled();
		expect(await ids(from)).toEqual([s.clientId]);
		expect(await to.solves.count()).toBe(0);

		// Copied, but the removal never happened.
		vi.spyOn(from.solves, 'bulkDelete').mockRejectedValueOnce(new Error('crash'));
		await expect(claimSolves(from, to, a, memoryStorage())).rejects.toThrow();
		expect(await ids(from)).toEqual([s.clientId]);
		expect(await ids(to)).toEqual([s.clientId]);

		await claimSolves(from, to, a, memoryStorage());
		expect(await ids(from)).toEqual([]);
		expect(await ids(to)).toEqual([s.clientId]);
	});

	it('two tabs at once neither lose nor duplicate, even with a solve saved meanwhile', async () => {
		const tab1 = shared();
		const tab2 = shared();
		for (let i = 0; i < 50; i++) await saveSolve(tab1, { ...base, createdAt: i });
		const to1 = member(a);
		const to2 = member(a);
		const [x, y, late] = await Promise.all([
			claimSolves(tab1, to1, a, memoryStorage()),
			claimSolves(tab2, to2, a, memoryStorage()),
			saveSolve(shared(), base)
		]);
		const left = await ids(tab1);
		expect(x + y + left.length).toBe(51);
		expect([...left, ...(await ids(to1))].sort()).toHaveLength(51);
		expect([...left, ...(await ids(to1))]).toContain(late.clientId);
	});
});

it('a session deleted logged out stays deleted after the login, until a solve needs it', async () => {
	const from = shared();
	const two = await createSession(from, '333', 'Two');
	await saveSolve(from, { ...base, sessionId: two.id });
	await deleteSession(from, two);
	const to = member(a);
	expect(await claimSolves(from, to, a, memoryStorage())).toBe(1);
	expect(await listSessions(to, '333')).toEqual([]);

	// Such as an import of the same file, whose sessions keep their ids.
	const again = shared();
	await again.sessions.put({ ...two, createdAt: 2 });
	await saveSolve(again, { ...base, sessionId: two.id });
	expect(await claimSolves(again, to, a, memoryStorage())).toBe(1);
	expect((await listSessions(to, '333')).map((s) => s.name)).toEqual(['Two']);
});

describe('rows of the version with one database', () => {
	it('one known member: everything waits for them, unseen by others', async () => {
		await oldRows({
			synced: { syncedAt: 5, serverKnown: true },
			edited: { serverKnown: true, penalty: 'plus2' },
			unsent: {}
		});
		const storage = oldCursors(a);
		const from = shared(storage);
		expect(await listSolves(from, '333', S333)).toEqual([]);
		const mine = await saveSolve(from, base);
		expect((await listSolves(from, '333', S333)).map((s) => s.clientId)).toEqual([mine.clientId]);

		const other = member(b);
		expect(await claimSolves(from, other, b, storage)).toBe(1);
		expect(await ids(other)).toEqual([mine.clientId]);
		expect(await ids(from)).toEqual(['edited', 'synced', 'unsent']);

		const owner = member(a);
		expect(await claimSolves(from, owner, a, storage)).toBe(3);
		expect(await owner.solves.get('edited')).toMatchObject({ penalty: 'plus2', syncedAt: null });
		expect(await ids(from)).toEqual([]);
	});

	it('several members: rows a server has never move', async () => {
		await oldRows({
			synced: { syncedAt: 5, serverKnown: true },
			edited: { serverKnown: true },
			deletedOnServer: { serverKnown: false, deleted: true, syncedAt: 5 },
			unsent: {}
		});
		const storage = oldCursors(a, b);
		const from = shared(storage);
		const to = member(a);
		expect(await claimSolves(from, to, a, storage)).toBe(1);
		expect(await ids(to)).toEqual(['unsent']);
		expect(await ids(from)).toEqual(['deletedOnServer', 'edited', 'synced']);
	});

	it('nobody logged in before: all of it is logged-out work, still shown and editable', async () => {
		await oldRows({ one: {}, refused: { syncedAt: -1 } });
		const from = shared();
		expect(await listSolves(from, '333', S333)).toHaveLength(2);
		await updateSolve(from, 'one', { penalty: 'dnf' });
		const to = member(a);
		expect(await claimSolves(from, to, a, memoryStorage())).toBe(2);
		expect((await to.solves.get('one'))?.penalty).toBe('dnf');
	});
});

it('a new member database starts with fresh cursors, an existing one keeps them', async () => {
	const storage = memoryStorage({ [cursorKey(a)]: 'x', [deletionCursorKey(a)]: 'x' });
	const db = member(a, storage);
	expect(db.name).toBe(memberDbName(a));
	await db.open();
	expect(storage.length).toBe(0);
	storage.setItem(cursorKey(a), 'y');
	db.close();
	await member(a, storage).open();
	expect(storage.getItem(cursorKey(a))).toBe('y');
});
