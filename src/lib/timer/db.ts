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
	/** At most 200 characters. */
	comment?: string;
	/** Last sync time; `null` = needs a push; `-1` = the server refused it (stays local). */
	syncedAt: number | null;
	deleted: boolean;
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
		.filter((s) => db.shows(s) || s.id === defaultSessionId(eventId))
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
	changes: Partial<Pick<StoredSolve, 'penalty' | 'timeMs' | 'source' | 'deleted'>>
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

export async function restoreSolve(db: SlowCubersDb, clientId: string): Promise<void> {
	await updateSolve(db, clientId, { deleted: false });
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
