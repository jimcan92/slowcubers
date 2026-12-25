import { and, asc, count, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { effectiveTime, pbProgression } from '#lib/stats-core.ts';
import { COMMENT_MAX } from '#lib/timer/db.ts';
import { saveBests, solvesForBests } from './bests.ts';
import { schema, type Db } from './db/index.ts';
import { inTurn, limitWaits, lockMembers, MemberBusy } from './member-turn.ts';

export const MAX_BATCH = 100;
/** Fits the server's body limit (512 KB) with full comments. */
export const MAX_UPDATES = 250;
export const MAX_PER_HOUR = 600;
export const MIN_GAP_MS = 1000;
export const FUTURE_SKEW_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST = Date.UTC(2010, 0, 1);

/** What an edit can change. */
const editFields = z.object({
	clientId: z.uuid(),
	sessionId: z.string().min(1).max(64).nullish(),
	timeMs: z.number().int().min(0).lt(DAY_MS),
	penalty: z.enum(['none', 'plus2', 'dnf']),
	source: z.enum(['timer', 'manual', 'offline']),
	/** Missing = the client does not know of one, '' = removed. */
	comment: z
		.string()
		// Postgres takes no NUL.
		.transform((s) => s.replaceAll('\0', '').trim())
		.pipe(z.string().max(COMMENT_MAX))
		.nullish()
});

const hasTime = (s: { timeMs: number; penalty: string }) => s.timeMs > 0 || s.penalty === 'dnf';
const NO_TIME = { message: 'A zero time is only valid for a DNF', path: ['timeMs'] };

export const clientSolveSchema = editFields
	.extend({
		eventId: z.string().min(1).max(10),
		inspectionMs: z.number().int().min(0).max(60_000).nullish(),
		scramble: z.string().max(2000),
		createdAt: z.number().int().min(EARLIEST)
	})
	.refine(hasTime, NO_TIME);

const solveEditSchema = editFields.refine(hasTime, NO_TIME);

export type ClientSolve = z.infer<typeof clientSolveSchema>;
export type SolveEdit = z.infer<typeof solveEditSchema>;

export const syncBody = z.object({ solves: z.array(clientSolveSchema).min(1).max(MAX_BATCH) });
export const updateBody = z.object({ solves: z.array(solveEditSchema).min(1).max(MAX_UPDATES) });
export const deleteBody = z.object({ clientIds: z.array(z.uuid()).min(1).max(500) });
export const pullQuery = z.object({
	since: z.coerce.number().int().min(0).default(0),
	afterId: z.coerce.number().int().min(0).default(0),
	limit: z.coerce.number().int().min(1).max(500).default(500)
});

export type SyncResult =
	| { ok: true; accepted: string[]; duplicates: string[] }
	| { ok: false; status: 400 | 429; error: string; fields?: Record<string, string[]> };

export type UpdateResult = { ok: true; updated: string[] } | typeof BUSY;
export type DeleteResult = { ok: true; deleted: string[] } | typeof BUSY;

async function knownEvents(db: Db): Promise<Set<string>> {
	const rows = await db.select({ id: schema.events.id }).from(schema.events);
	return new Set(rows.map((r) => r.id));
}

/** True when the batch has more than one solve per second on average (by createdAt). */
export function tooDense(createdAts: number[]): boolean {
	if (createdAts.length < 2) return false;
	const span = Math.max(...createdAts) - Math.min(...createdAts);
	return span < (createdAts.length - 1) * MIN_GAP_MS;
}

/** The client backs off and tries again, as for the other limits. */
const BUSY = { ok: false, status: 429, error: 'busy' } as const;

function busyOr(e: unknown): typeof BUSY {
	if (e instanceof MemberBusy) return BUSY;
	throw e;
}

/** Every statement runs in the transaction, so none is without a time limit. */
function locked<T>(db: Db, userId: string, work: (tx: Db) => Promise<T>): Promise<T> {
	return db.transaction(async (t) => {
		const tx = t as unknown as Db;
		await limitWaits(tx);
		await lockMembers(tx, [userId]);
		return work(tx);
	});
}

/** One call per member at a time, see `inTurn`. */
export function syncSolves(
	db: Db,
	userId: string,
	input: ClientSolve[],
	now = Date.now()
): Promise<SyncResult> {
	return inTurn(userId, () => locked(db, userId, (tx) => sync(tx, userId, input, now))).catch(
		busyOr
	);
}

async function sync(
	db: Db,
	userId: string,
	input: ClientSolve[],
	now: number
): Promise<SyncResult> {
	// Same clientId twice in one batch: keep the first.
	const seen = new Set<string>();
	const solves = input.filter((s) => !seen.has(s.clientId) && seen.add(s.clientId));

	const events = await knownEvents(db);
	const fields: Record<string, string[]> = {};
	solves.forEach((s, i) => {
		if (!events.has(s.eventId)) (fields[`solves.${i}.eventId`] ??= []).push('unknown event');
		if (s.createdAt > now + FUTURE_SKEW_MS) {
			(fields[`solves.${i}.createdAt`] ??= []).push('in the future');
		}
	});
	if (Object.keys(fields).length) return { ok: false, status: 400, error: 'invalid_body', fields };

	if (tooDense(solves.map((s) => s.createdAt))) {
		return { ok: false, status: 429, error: 'too_fast' };
	}

	const ids = solves.map((s) => s.clientId);
	const existing = await db
		.select({ clientId: schema.solves.clientId })
		.from(schema.solves)
		.where(and(eq(schema.solves.userId, userId), inArray(schema.solves.clientId, ids)));
	const dupes = new Set(existing.map((r) => r.clientId));
	const fresh = solves.filter((s) => !dupes.has(s.clientId));
	if (fresh.length === 0) return { ok: true, accepted: [], duplicates: ids };

	const [{ n }] = await db
		.select({ n: count() })
		.from(schema.solves)
		.where(
			and(
				eq(schema.solves.userId, userId),
				gt(schema.solves.syncedAt, new Date(now - 60 * 60 * 1000))
			)
		);
	if (n + fresh.length > MAX_PER_HOUR) return { ok: false, status: 429, error: 'hourly_limit' };

	const syncedAt = new Date(now);
	const sessionIds = await mapSessions(db, userId, fresh);
	const rows = await db
		.insert(schema.solves)
		.values(
			fresh.map((s) => ({
				userId,
				clientId: s.clientId,
				eventId: s.eventId,
				sessionId: s.sessionId ? (sessionIds.get(s.sessionId) ?? null) : null,
				timeMs: s.timeMs,
				penalty: s.penalty,
				inspectionMs: s.inspectionMs ?? null,
				scramble: s.scramble,
				source: s.source,
				ranked: false,
				comment: s.comment,
				createdAt: new Date(s.createdAt),
				syncedAt
			}))
		)
		.onConflictDoNothing({ target: [schema.solves.userId, schema.solves.clientId] })
		.returning({ clientId: schema.solves.clientId, eventId: schema.solves.eventId });
	for (const eventId of new Set(rows.map((r) => r.eventId))) {
		await refreshEvent(db, userId, eventId);
	}
	const accepted = rows.map((r) => r.clientId);
	if (accepted.length) {
		// The solve is back (an edit or an undo), so other devices must not delete it.
		await db
			.delete(schema.solveDeletions)
			.where(
				and(
					eq(schema.solveDeletions.userId, userId),
					inArray(schema.solveDeletions.clientId, accepted)
				)
			);
	}
	const acceptedSet = new Set(accepted);
	return { ok: true, accepted, duplicates: ids.filter((id) => !acceptedSet.has(id)) };
}

/**
 * Edits solves in place, so they keep their id and place in the PB history, and the rank while the
 * result stays. Solves that the member does not have here are left out of the answer.
 */
export function updateSolves(
	db: Db,
	userId: string,
	input: SolveEdit[],
	now = Date.now()
): Promise<UpdateResult> {
	return inTurn(userId, () => locked(db, userId, (tx) => update(tx, userId, input, now))).then(
		(updated) => ({ ok: true, updated }) as const,
		busyOr
	);
}

async function update(db: Db, userId: string, input: SolveEdit[], now: number): Promise<string[]> {
	const s = schema.solves;
	const edits = new Map(input.map((e) => [e.clientId, e]));
	const rows = await db
		.select({
			id: s.id,
			clientId: s.clientId,
			eventId: s.eventId,
			sessionId: s.sessionId,
			timeMs: s.timeMs,
			penalty: s.penalty
		})
		.from(s)
		.where(and(eq(s.userId, userId), inArray(s.clientId, [...edits.keys()])));
	const pairs = rows.map((row) => ({ row, edit: edits.get(row.clientId)! }));
	const sessionIds = await mapSessions(
		db,
		userId,
		pairs.map(({ row, edit }) => ({ eventId: row.eventId, sessionId: edit.sessionId }))
	);

	/** A big move makes the same change to many solves: one statement each. */
	const groups = new Map<string, { set: Partial<typeof s.$inferInsert>; ids: number[] }>();
	const stale = new Set<string>();
	for (const { row, edit } of pairs) {
		const set: Partial<typeof s.$inferInsert> = {};
		if (edit.penalty !== row.penalty || edit.timeMs !== row.timeMs) {
			Object.assign(set, {
				timeMs: edit.timeMs,
				penalty: edit.penalty,
				source: edit.source,
				ranked: false
			});
		}
		const sessionId = edit.sessionId && sessionIds.get(edit.sessionId);
		if (sessionId && sessionId !== row.sessionId) set.sessionId = sessionId;
		if (Object.keys(set).length) stale.add(row.eventId);
		if (typeof edit.comment === 'string') set.comment = edit.comment;
		const key = JSON.stringify(set);
		const group = groups.get(key);
		if (group) group.ids.push(row.id);
		else groups.set(key, { set, ids: [row.id] });
	}
	const changedAt = new Date(now);
	for (const { set, ids } of groups.values()) {
		await db
			.update(s)
			// Always a new time: the device may have passed over a change of another one.
			.set({ ...set, changedAt })
			.where(inArray(s.id, ids));
	}
	// Averages never cross sessions, so a move can change the bests too.
	for (const eventId of stale) await refreshEvent(db, userId, eventId);
	return rows.map((r) => r.clientId);
}

/** Client session ids → practice_sessions.id, creating rows for new ones. */
async function mapSessions(
	db: Db,
	userId: string,
	solves: Pick<ClientSolve, 'sessionId' | 'eventId'>[]
) {
	const first = new Map<string, string>();
	for (const s of solves)
		if (s.sessionId && !first.has(s.sessionId)) first.set(s.sessionId, s.eventId);
	const map = new Map<string, string>();
	if (first.size === 0) return map;
	await db
		.insert(schema.practiceSessions)
		.values(
			[...first].map(([clientId, eventId]) => ({ userId, eventId, clientId, name: 'Session' }))
		)
		.onConflictDoNothing();
	const rows = await db
		.select({ id: schema.practiceSessions.id, clientId: schema.practiceSessions.clientId })
		.from(schema.practiceSessions)
		.where(
			and(
				eq(schema.practiceSessions.userId, userId),
				inArray(schema.practiceSessions.clientId, [...first.keys()])
			)
		);
	for (const r of rows) if (r.clientId) map.set(r.clientId, r.id);
	return map;
}

const PB_WINDOWS = [
	['single', 1],
	['ao5', 5],
	['ao12', 12]
] as const;

/** After solves of an event changed: rebuilds its PB history and bests from the stored solves. */
export async function refreshEvent(db: Db, userId: string, eventId: string): Promise<void> {
	// Read once for both: a member can have tens of thousands of solves.
	const rows = await solvesForBests(db, userId, eventId);
	await savePbs(db, userId, eventId, rows);
	await saveBests(db, userId, eventId, rows);
}

/** Replaces the user's `ok` PB history for one event. */
async function savePbs(
	db: Db,
	userId: string,
	eventId: string,
	rows: Awaited<ReturnType<typeof solvesForBests>>
): Promise<void> {
	const times = rows.map(effectiveTime);

	await db
		.delete(schema.personalBests)
		.where(
			and(
				eq(schema.personalBests.userId, userId),
				eq(schema.personalBests.eventId, eventId),
				eq(schema.personalBests.status, 'ok')
			)
		);
	const values: (typeof schema.personalBests.$inferInsert)[] = [];
	for (const [kind, window] of PB_WINDOWS) {
		for (const step of pbProgression(times, window)) {
			values.push({
				userId,
				eventId,
				kind,
				valueMs: step.valueMs,
				solveIds: step.indexes.map((i) => rows[i].id),
				achievedAt: rows[step.at].createdAt,
				status: 'ok'
			});
		}
	}
	if (values.length) await db.insert(schema.personalBests).values(values);
}

/** Deletes own solves and leaves a tombstone for each, so other devices drop them too. */
export function deleteSolves(db: Db, userId: string, clientIds: string[]): Promise<DeleteResult> {
	return inTurn(userId, () => locked(db, userId, (tx) => remove(tx, userId, clientIds))).then(
		(deleted) => ({ ok: true, deleted }) as const,
		busyOr
	);
}

async function remove(db: Db, userId: string, clientIds: string[]): Promise<string[]> {
	const rows = await db
		.delete(schema.solves)
		.where(and(eq(schema.solves.userId, userId), inArray(schema.solves.clientId, clientIds)))
		.returning({ clientId: schema.solves.clientId, eventId: schema.solves.eventId });
	for (const eventId of new Set(rows.map((r) => r.eventId))) {
		await refreshEvent(db, userId, eventId);
	}
	if (rows.length) {
		// Written last and timed here, so the timestamp is close to the commit. A JS Date keeps
		// it at milliseconds, which is what the pull cursor compares.
		const deletedAt = new Date();
		const ids = rows.map((r) => r.clientId);
		const d = schema.solveDeletions;
		// Replace, so a cursor already past an old tombstone sees the new id and time.
		await db.delete(d).where(and(eq(d.userId, userId), inArray(d.clientId, ids)));
		await db
			.insert(d)
			.values(ids.map((clientId) => ({ userId, clientId, deletedAt })))
			.onConflictDoUpdate({ target: [d.userId, d.clientId], set: { deletedAt } });
	}
	return rows.map((r) => r.clientId);
}

export interface PulledSolve extends ClientSolve {
	syncedAt: number;
}

export async function pullSolves(
	db: Db,
	userId: string,
	q: z.infer<typeof pullQuery>
): Promise<{ solves: PulledSolve[]; next: { since: number; afterId: number } | null }> {
	const s = schema.solves;
	const since = sql.param(new Date(q.since), s.syncedAt);
	const at = sql`coalesce(${s.changedAt}, ${s.syncedAt})`.mapWith(s.syncedAt);
	const rows = await db
		.select({
			id: s.id,
			clientId: s.clientId,
			eventId: s.eventId,
			sessionId: schema.practiceSessions.clientId,
			timeMs: s.timeMs,
			penalty: s.penalty,
			inspectionMs: s.inspectionMs,
			scramble: s.scramble,
			source: s.source,
			comment: s.comment,
			createdAt: s.createdAt,
			syncedAt: at
		})
		.from(s)
		.leftJoin(schema.practiceSessions, eq(schema.practiceSessions.id, s.sessionId))
		.where(and(eq(s.userId, userId), or(gt(at, since), and(eq(at, since), gt(s.id, q.afterId)))))
		.orderBy(asc(at), asc(s.id))
		.limit(q.limit);
	const solves = rows.map((r) => ({
		clientId: r.clientId,
		eventId: r.eventId,
		sessionId: r.sessionId,
		timeMs: r.timeMs,
		penalty: r.penalty,
		inspectionMs: r.inspectionMs,
		scramble: r.scramble,
		source: r.source,
		comment: r.comment,
		createdAt: r.createdAt.getTime(),
		syncedAt: r.syncedAt.getTime()
	}));
	const last = rows.at(-1);
	const next =
		rows.length === q.limit && last ? { since: last.syncedAt.getTime(), afterId: last.id } : null;
	return { solves, next };
}

/** Own deleted solves after a cursor; same paging as `pullSolves`. */
export async function pullDeletions(
	db: Db,
	userId: string,
	q: z.infer<typeof pullQuery>
): Promise<{
	clientIds: string[];
	next: { since: number; afterId: number } | null;
	lastDeletedAt: number | null;
}> {
	const since = new Date(q.since);
	const d = schema.solveDeletions;
	const rows = await db
		.select({ id: d.id, clientId: d.clientId, deletedAt: d.deletedAt })
		.from(d)
		.where(
			and(
				eq(d.userId, userId),
				or(gt(d.deletedAt, since), and(eq(d.deletedAt, since), gt(d.id, q.afterId)))
			)
		)
		.orderBy(asc(d.deletedAt), asc(d.id))
		.limit(q.limit);
	const last = rows.at(-1);
	const lastDeletedAt = last ? last.deletedAt.getTime() : null;
	const next =
		rows.length === q.limit && last ? { since: last.deletedAt.getTime(), afterId: last.id } : null;
	return { clientIds: rows.map((r) => r.clientId), next, lastDeletedAt };
}

/** Current PBs (best `ok` value per event and kind). */
export async function currentPbs(db: Db, userId: string) {
	const pb = schema.personalBests;
	return db
		.select({
			eventId: pb.eventId,
			kind: pb.kind,
			valueMs: sql<number>`min(${pb.valueMs})`.mapWith(Number)
		})
		.from(pb)
		.where(and(eq(pb.userId, userId), eq(pb.status, 'ok')))
		.groupBy(pb.eventId, pb.kind);
}
