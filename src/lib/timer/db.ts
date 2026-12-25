import { Dexie, type Table } from 'dexie';
import type { Penalty } from './machine.ts';
import { canHave, normalizePenalty } from './stats.ts';

export type SolveSource = 'timer' | 'manual' | 'offline' | 'import';

export interface StoredSolve {
	clientId: string;
	eventId: string;
	sessionId: string;
	/** Raw time in ms before penalties (centimoves for FMC). */
	timeMs: number;
	penalty: Penalty;
	inspectionMs: number | null;
	scramble: string;
	source: SolveSource;
	createdAt: number;
	/** Last sync time; `null` = needs a push; `-1` = the server refused it (stays local). */
	syncedAt: number | null;
	deleted: boolean;
	/** The member's own note. '' = removed here, which the server must hear; missing = not known. */
	comment?: string;
	/** The server has a copy (so an edit or delete must reach it). */
	serverKnown?: boolean;
	/** Made logged out. Only in the shared database (see accounts.ts). */
	guest?: true;
}

export interface StoredSession {
	id: string;
	eventId: string;
	name: string;
	createdAt: number;
	/** Hidden. The row stays, so a solve that still turns up for it brings the session back by name. */
	deleted?: true;
	guest?: true;
}

/** The logged-out database; before accounts had their own, everyone's. */
export const SHARED_DB = 'slowcubers';

/** localStorage key of the pre-Dexie timer (scaffold). */
export const LEGACY_KEY = 'slowcubers:session:v1';

export class SlowCubersDb extends Dexie {
	solves!: Table<StoredSolve, string>;
	sessions!: Table<StoredSession, string>;
	/** False for rows that must stay hidden (another account's, in the shared database). */
	shows: (row: StoredSolve | StoredSession) => boolean = () => true;

	constructor(name = SHARED_DB, deps?: { indexedDB: IDBFactory; IDBKeyRange: typeof IDBKeyRange }) {
		super(name, deps);
		this.version(1).stores({
			solves: 'clientId, [eventId+sessionId+createdAt], eventId, createdAt',
			sessions: 'id, eventId, createdAt'
		});
	}
}

export function defaultSessionId(eventId: string): string {
	return `${eventId}:default`;
}

export const COMMENT_MAX = 200;

/** A comment as it is stored, here and on the server (Postgres takes no NUL). */
export function cleanComment(text: string | null | undefined): string {
	const cut = (text ?? '').replaceAll('\0', '').trim().slice(0, COMMENT_MAX);
	// Not in the middle of an emoji.
	return cut.replace(/[\uD800-\uDBFF]$/, '').trim();
}

function uuid(): string {
	return crypto.randomUUID();
}

export async function ensureDefaultSession(
	db: SlowCubersDb,
	eventId: string
): Promise<StoredSession> {
	const id = defaultSessionId(eventId);
	const existing = await db.sessions.get(id);
	if (existing) return existing;
	const session = { id, eventId, name: 'Session 1', createdAt: Date.now() };
	await db.sessions.put(session);
	return session;
}

export async function listSessions(db: SlowCubersDb, eventId: string): Promise<StoredSession[]> {
	const rows = await db.sessions.where('eventId').equals(eventId).toArray();
	return rows
		.filter((s) => s.id === defaultSessionId(eventId) || (db.shows(s) && !s.deleted))
		.sort((a, b) => a.createdAt - b.createdAt);
}

export async function createSession(
	db: SlowCubersDb,
	eventId: string,
	name: string
): Promise<StoredSession> {
	const session = { id: uuid(), eventId, name: name.trim() || 'Session', createdAt: Date.now() };
	await db.sessions.add(session);
	return session;
}

export async function renameSession(db: SlowCubersDb, id: string, name: string): Promise<void> {
	await db.sessions.update(id, { name: name.trim() || 'Session' });
}

/** A solve must never be out of sight: a deleted session that gets one is back. */
export async function showSessions(db: SlowCubersDb, ids: string[]): Promise<number> {
	return db.sessions
		.where('id')
		.anyOf(ids)
		.filter((s) => !!s.deleted)
		.modify((s) => void delete s.deleted);
}

export type NewSolve = Pick<
	StoredSolve,
	'eventId' | 'sessionId' | 'timeMs' | 'penalty' | 'scramble'
> &
	Partial<Pick<StoredSolve, 'inspectionMs' | 'source' | 'createdAt' | 'clientId'>>;

export async function saveSolve(db: SlowCubersDb, input: NewSolve): Promise<StoredSolve> {
	const solve: StoredSolve = {
		clientId: input.clientId ?? uuid(),
		eventId: input.eventId,
		sessionId: input.sessionId,
		timeMs: Math.round(input.timeMs),
		penalty: input.penalty,
		inspectionMs: input.inspectionMs ?? null,
		scramble: input.scramble,
		source: input.source ?? 'timer',
		createdAt: input.createdAt ?? Date.now(),
		syncedAt: null,
		deleted: false
	};
	await db.solves.put(solve);
	// Another tab may have deleted the session meanwhile.
	await showSessions(db, [solve.sessionId]);
	return solve;
}

/** Solves of one session, oldest first, without deleted ones. */
export async function listSolves(
	db: SlowCubersDb,
	eventId: string,
	sessionId: string
): Promise<StoredSolve[]> {
	return db.solves
		.where('[eventId+sessionId+createdAt]')
		.between([eventId, sessionId, Dexie.minKey], [eventId, sessionId, Dexie.maxKey])
		.filter((s) => !s.deleted && db.shows(s))
		.toArray();
}

/** Solves of the event's other sessions, each session oldest first, without deleted ones. */
export async function listOtherSolves(
	db: SlowCubersDb,
	eventId: string,
	sessionId: string
): Promise<StoredSolve[]> {
	// Filtered after the read: Dexie's filter() goes row by row, slow with thousands of solves.
	const rows = await db.solves
		.where('[eventId+sessionId+createdAt]')
		.between([eventId, Dexie.minKey], [eventId, Dexie.maxKey])
		.toArray();
	return rows.filter((s) => s.sessionId !== sessionId && !s.deleted && db.shows(s));
}

/** Changes nothing when the solve cannot have the penalty. */
export async function updateSolve(
	db: SlowCubersDb,
	clientId: string,
	changes: Partial<Pick<StoredSolve, 'penalty' | 'timeMs' | 'source' | 'deleted' | 'comment'>>
): Promise<StoredSolve | undefined> {
	const { penalty } = changes;
	await db.solves
		.where('clientId')
		.equals(clientId)
		.filter((s) => !penalty || canHave({ ...s, ...changes }, penalty))
		.modify({ ...changes, syncedAt: null });
	return db.solves.get(clientId);
}

/** Soft delete so a later sync can tell the server; undo flips it back. */
export async function deleteSolve(db: SlowCubersDb, clientId: string): Promise<void> {
	await updateSolve(db, clientId, { deleted: true });
}

/** False when the solve is not in this database. */
export async function restoreSolve(db: SlowCubersDb, clientId: string): Promise<boolean> {
	return (await restoreSolves(db, [clientId])) > 0;
}

/** Undo of a delete. Returns how many of the solves are in this database. */
export async function restoreSolves(db: SlowCubersDb, clientIds: string[]): Promise<number> {
	return db.transaction('rw', db.solves, db.sessions, async () => {
		const rows = (await db.solves.bulkGet(clientIds)).filter((s) => !!s);
		await db.solves.bulkPut(rows.map((s) => ({ ...s, deleted: false, syncedAt: null })));
		await showSessions(db, [...new Set(rows.map((s) => s.sessionId))]);
		return rows.length;
	});
}

type SessionKey = Pick<StoredSession, 'id' | 'eventId'>;

async function visibleRows(db: SlowCubersDb, { id, eventId }: SessionKey) {
	// Filtered after the read, see listOtherSolves.
	const rows = await db.solves
		.where('[eventId+sessionId+createdAt]')
		.between([eventId, id, Dexie.minKey], [eventId, id, Dexie.maxKey])
		.toArray();
	return rows.filter((s) => db.shows(s));
}

/** Deletes the solves of a session, as `deleteSolve` does. Returns their ids, for Undo. */
export async function clearSession(db: SlowCubersDb, session: SessionKey): Promise<string[]> {
	return db.transaction('rw', db.solves, async () => {
		const rows = (await visibleRows(db, session)).filter((s) => !s.deleted);
		await db.solves.bulkPut(rows.map((s) => ({ ...s, deleted: true, syncedAt: null })));
		return rows.map((s) => s.clientId);
	});
}

const isDefault = ({ id, eventId }: SessionKey) => id === defaultSessionId(eventId);

/** Deletes a session with its solves. The default session always exists. */
export async function deleteSession(db: SlowCubersDb, session: SessionKey): Promise<string[]> {
	if (isDefault(session)) throw new Error('The default session cannot be deleted');
	return db.transaction('rw', db.solves, db.sessions, async () => {
		const ids = await clearSession(db, session);
		await db.sessions.update(session.id, { deleted: true });
		return ids;
	});
}

/**
 * Puts solves that are in session `from` into session `to`. Returns how many of `clientIds` are in
 * this database.
 */
export async function moveSolves(
	db: SlowCubersDb,
	clientIds: string[],
	from: string,
	to: string
): Promise<number> {
	return db.transaction('rw', db.solves, db.sessions, async () => {
		const rows = (await db.solves.bulkGet(clientIds)).filter((s) => !!s);
		await db.solves.bulkPut(
			rows
				.filter((s) => s.sessionId === from)
				// A deleted solve only moves for its own Undo; the server need not know.
				.map((s) => ({ ...s, sessionId: to, syncedAt: s.deleted ? s.syncedAt : null }))
		);
		await showSessions(db, [to]);
		return rows.length;
	});
}

/** Moves all solves of a session to another one; only the default session stays, empty. */
export async function mergeSession(
	db: SlowCubersDb,
	session: SessionKey,
	into: string
): Promise<string[]> {
	return db.transaction('rw', db.solves, db.sessions, async () => {
		const ids = (await visibleRows(db, session)).map((s) => s.clientId);
		await moveSolves(db, ids, session.id, into);
		if (!isDefault(session)) await db.sessions.update(session.id, { deleted: true });
		return ids;
	});
}

interface LegacySolve {
	id?: string;
	event?: string;
	scramble?: string;
	ms?: number;
	penalty?: string;
	at?: number;
}

/** Move solves from the scaffold's localStorage into IndexedDB once, then drop the key. */
export async function migrateLegacy(
	db: SlowCubersDb,
	storage: Pick<Storage, 'getItem' | 'removeItem'>
): Promise<number> {
	const raw = storage.getItem(LEGACY_KEY);
	if (raw === null) return 0;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		parsed = [];
	}
	const list = Array.isArray(parsed) ? (parsed as LegacySolve[]) : [];
	const solves: StoredSolve[] = [];
	const events = new Set<string>();
	for (const old of list) {
		if (typeof old?.ms !== 'number' || typeof old.event !== 'string') continue;
		events.add(old.event);
		solves.push({
			clientId: old.id ?? uuid(),
			eventId: old.event,
			sessionId: defaultSessionId(old.event),
			timeMs: Math.round(old.ms),
			penalty: normalizePenalty(old.penalty ?? 'none'),
			inspectionMs: null,
			scramble: old.scramble ?? '',
			source: 'timer',
			createdAt: old.at ?? Date.now(),
			syncedAt: null,
			deleted: false
		});
	}
	await db.transaction('rw', db.solves, db.sessions, async () => {
		for (const e of events) await ensureDefaultSession(db, e);
		await db.solves.bulkPut(solves);
	});
	storage.removeItem(LEGACY_KEY);
	return solves.length;
}
