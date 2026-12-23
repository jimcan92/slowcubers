import { and, asc, count, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { effectiveTime, pbProgression } from '#lib/stats-core.ts';
import { saveBests, solvesForBests } from './bests.ts';
import { schema, type Db } from './db/index.ts';
import { inTurn, limitWaits, lockMembers, MemberBusy } from './member-turn.ts';

export const MAX_BATCH = 100;
export const MAX_PER_HOUR = 600;
export const MIN_GAP_MS = 1000;
export const FUTURE_SKEW_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST = Date.UTC(2010, 0, 1);

export const clientSolveSchema = z
	.object({
		clientId: z.uuid(),
		eventId: z.string().min(1).max(10),
		sessionId: z.string().min(1).max(64).nullish(),
		timeMs: z.number().int().min(0).lt(DAY_MS),
		penalty: z.enum(['none', 'plus2', 'dnf']),
		inspectionMs: z.number().int().min(0).max(60_000).nullish(),
		scramble: z.string().max(2000),
		source: z.enum(['timer', 'manual', 'offline']),
		createdAt: z.number().int().min(EARLIEST)
	})
	.refine((s) => s.timeMs > 0 || s.penalty === 'dnf', {
		message: 'A zero time is only valid for a DNF',
		path: ['timeMs']
	});

export type ClientSolve = z.infer<typeof clientSolveSchema>;

export const syncBody = z.object({ solves: z.array(clientSolveSchema).min(1).max(MAX_BATCH) });
export const deleteBody = z.object({ clientIds: z.array(z.uuid()).min(1).max(500) });
export const pullQuery = z.object({
	since: z.coerce.number().int().min(0).default(0),
	afterId: z.coerce.number().int().min(0).default(0),
	limit: z.coerce.number().int().min(1).max(500).default(500)
});

export type SyncResult =
	| { ok: true; accepted: string[]; duplicates: string[] }
	| { ok: false; status: 400 | 429; error: string; fields?: Record<string, string[]> };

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

/** Client session ids → practice_sessions.id, creating rows for new ones. */
async function mapSessions(db: Db, userId: string, solves: ClientSolve[]) {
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
	const since = new Date(q.since);
	const s = schema.solves;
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
			createdAt: s.createdAt,
			syncedAt: s.syncedAt
		})
		.from(s)
		.leftJoin(schema.practiceSessions, eq(schema.practiceSessions.id, s.sessionId))
		.where(
			and(
				eq(s.userId, userId),
				or(gt(s.syncedAt, since), and(eq(s.syncedAt, since), gt(s.id, q.afterId)))
			)
		)
		.orderBy(asc(s.syncedAt), asc(s.id))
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
