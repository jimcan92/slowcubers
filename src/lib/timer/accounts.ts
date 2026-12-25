import { Dexie } from 'dexie';
import { cursorKey, deletionCursorKey } from '#lib/sync/client.ts';
import {
	SHARED_DB,
	SlowCubersDb,
	defaultSessionId,
	showSessions,
	type StoredSession,
	type StoredSolve
} from './db.ts';

/**
 * One database per account. Logged out uses the shared "slowcubers" database, which older versions
 * used for every account, so it can still hold rows of members ("waiting" rows).
 */

/** Pull cursors of the versions that shared one database. Only read, to know who used it. */
const OLD_CURSOR = 'slowcubers:pull-cursor:';

type ReadStorage = Pick<Storage, 'length' | 'key'>;

const LOGGED_OUT = Symbol('logged out');

/** Tells whose a row of the shared database is; `null` when that cannot be known. */
function ownerRule(storage: ReadStorage) {
	const members: string[] = [];
	for (let i = 0; i < storage.length; i++) {
		const key = storage.key(i);
		if (key?.startsWith(OLD_CURSOR)) members.push(key.slice(OLD_CURSOR.length));
	}
	return (row: Partial<StoredSolve> & { guest?: true }): string | null | typeof LOGGED_OUT => {
		if (row.guest) return LOGGED_OUT;
		if (members.length === 1) return members[0];
		const onServer = row.serverKnown !== undefined || (row.syncedAt ?? 0) > 0;
		return onServer ? null : LOGGED_OUT;
	};
}

/** The logged-out database: marks every new row and hides the waiting ones. */
export function openSharedDb(storage: ReadStorage = localStorage, name = SHARED_DB): SlowCubersDb {
	const db = new SlowCubersDb(name);
	const ownerOf = ownerRule(storage);
	db.shows = (row) => ownerOf(row) === LOGGED_OUT;
	// Hooks, so no way of adding rows can forget the mark.
	db.solves.hook('creating', (_, row) => void (row.guest = true));
	db.sessions.hook('creating', (_, row) => void (row.guest = true));
	return db;
}

export function memberDbName(userId: string): string {
	return `${SHARED_DB}-user-${userId}`;
}

export function openMemberDb(
	userId: string,
	storage: Pick<Storage, 'removeItem'> = localStorage
): SlowCubersDb {
	const db = new SlowCubersDb(memberDbName(userId));
	// A database that was just created must get everything from the server again.
	db.on('populate', () => {
		storage.removeItem(cursorKey(userId));
		storage.removeItem(deletionCursorKey(userId));
	});
	return db;
}

/**
 * Move the solves made logged out, and rows waiting for this member, into the member's database.
 * The shared database stays locked meanwhile, so nothing changes there and other tabs wait. The
 * member's copy is committed before the shared rows go: after a crash the move just runs again.
 */
export async function claimSolves(
	shared: SlowCubersDb,
	member: SlowCubersDb,
	userId: string,
	storage: ReadStorage = localStorage
): Promise<number> {
	const ownerOf = ownerRule(storage);
	const mine = (row: StoredSolve | StoredSession) => {
		const owner = ownerOf(row);
		return owner === LOGGED_OUT || owner === userId;
	};
	return shared.transaction('rw', shared.solves, shared.sessions, async () => {
		const solves = await shared.solves.filter(mine).toArray();
		const sessions = new Map((await shared.sessions.filter(mine).toArray()).map((s) => [s.id, s]));
		for (const s of solves) {
			if (sessions.has(s.sessionId)) continue;
			// Gone, or another member's: then even its name is theirs.
			sessions.set(s.sessionId, {
				id: s.sessionId,
				eventId: s.eventId,
				name: s.sessionId === defaultSessionId(s.eventId) ? 'Session 1' : 'Session',
				createdAt: s.createdAt
			});
		}
		if (!solves.length && !sessions.size) return 0;

		await Dexie.waitFor(
			member.transaction('rw', member.solves, member.sessions, async () => {
				await addMissing(member.sessions, [...sessions.values()], (s) => s.id);
				const added = await addMissing(member.solves, solves, (s) => s.clientId);
				await showSessions(member, [
					...new Set(added.filter((s) => !s.deleted).map((s) => s.sessionId))
				]);
			})
		);

		await shared.solves.bulkDelete(solves.map((s) => s.clientId));
		// A session stays while waiting rows still use it.
		const used = new Set((await shared.solves.toArray()).map((s) => s.sessionId));
		await shared.sessions.bulkDelete([...sessions.keys()].filter((id) => !used.has(id)));
		return solves.length;
	});
}

/** What the member already has is at least as new, so it is kept. */
async function addMissing<T extends { guest?: true }>(
	table: Dexie.Table<T, string>,
	rows: T[],
	idOf: (row: T) => string
) {
	const existing = await table.bulkGet(rows.map(idOf));
	const missing = rows.filter((_, i) => !existing[i]);
	await table.bulkAdd(
		missing.map((row) => {
			const copy = { ...row };
			delete copy.guest;
			return copy;
		})
	);
	return missing;
}
