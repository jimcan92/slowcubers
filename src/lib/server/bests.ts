import { and, asc, eq, lt } from 'drizzle-orm';
import { defaultSessionId } from '#lib/timer/db.ts';
import { pbHistory, resultOf, type PbKind } from '#lib/timer/stats.ts';
import { schema, type Db } from './db/index.ts';
import type { SolveRow } from './db/schema.ts';
import { lockMembers } from './member-turn.ts';

export type BestSolve = Pick<SolveRow, 'timeMs' | 'penalty' | 'createdAt' | 'clientId'> & {
	/** The member's own id of the session (`practice_sessions.client_id`). */
	session: string | null;
};

type Best = { value: number; at: Date } | null;
export type Bests = Record<PbKind, Best>;

/**
 * The best single, Ao5 and Ao12 of an event as the member's own timer shows them: counted per
 * session with the functions of the timer, then the best session wins.
 */
export function bestsOf(eventId: string, solves: BestSolve[]): Bests {
	const sessions = new Map<string, BestSolve[]>();
	for (const s of solves) {
		// Devices put solves without a session into the event's first one.
		const id = s.session ?? defaultSessionId(eventId);
		const list = sessions.get(id);
		if (list) list.push(s);
		else sessions.set(id, [s]);
	}
	const bests: Bests = { single: null, ao5: null, ao12: null };
	for (const list of sessions.values()) {
		// The order of the timer's own list (its index ends in createdAt, then clientId).
		list.sort(
			(a, b) =>
				a.createdAt.getTime() - b.createdAt.getTime() ||
				(a.clientId < b.clientId ? -1 : a.clientId > b.clientId ? 1 : 0)
		);
		for (const { kind, value, index } of pbHistory(list.map(resultOf))) {
			const at = list[index].createdAt;
			const best = bests[kind];
			if (!best || value < best.value || (value === best.value && at < best.at))
				bests[kind] = { value, at };
		}
	}
	return bests;
}

/** Stores the bests of one event. `solves`: all solves the member has of it. */
export async function saveBests(
	db: Db,
	userId: string,
	eventId: string,
	solves: BestSolve[]
): Promise<void> {
	const b = schema.memberBests;
	if (solves.length === 0) {
		await db.delete(b).where(and(eq(b.userId, userId), eq(b.eventId, eventId)));
		return;
	}
	const { single, ao5, ao12 } = bestsOf(eventId, solves);
	// Kept without any time (only DNFs) too: it says the member has solves of this event.
	const values = {
		singleMs: single?.value ?? null,
		singleAt: single?.at ?? null,
		ao5Ms: ao5?.value ?? null,
		ao5At: ao5?.at ?? null,
		ao12Ms: ao12?.value ?? null,
		ao12At: ao12?.at ?? null,
		updatedAt: new Date()
	};
	await db
		.insert(b)
		.values({ userId, eventId, ...values })
		.onConflictDoUpdate({ target: [b.userId, b.eventId], set: values });
}

/** Fills `member_bests` from the stored solves, for members who synced before it existed. */
export async function backfillBests(
	db: Db,
	log: (msg: string) => void = () => {}
): Promise<{ members: number; events: number }> {
	const s = schema.solves;
	const pairs = await db
		.selectDistinct({ userId: s.userId, eventId: s.eventId })
		.from(s)
		.orderBy(asc(s.userId), asc(s.eventId));
	for (const [i, { userId, eventId }] of pairs.entries()) {
		await db.transaction(async (t) => {
			const tx = t as unknown as Db;
			await lockMembers(tx, [userId]);
			await saveBests(tx, userId, eventId, await solvesForBests(tx, userId, eventId));
		});
		if ((i + 1) % 100 === 0) log(`${i + 1} of ${pairs.length}`);
	}
	return { members: new Set(pairs.map((p) => p.userId)).size, events: pairs.length };
}

/** A member's solves of one event, oldest first, with what PBs and bests need. */
export async function solvesForBests(db: Db, userId: string, eventId: string, before?: Date) {
	const s = schema.solves;
	return db
		.select({
			id: s.id,
			clientId: s.clientId,
			session: schema.practiceSessions.clientId,
			timeMs: s.timeMs,
			penalty: s.penalty,
			createdAt: s.createdAt
		})
		.from(s)
		.leftJoin(schema.practiceSessions, eq(schema.practiceSessions.id, s.sessionId))
		.where(and(eq(s.userId, userId), eq(s.eventId, eventId), before && lt(s.createdAt, before)))
		.orderBy(asc(s.createdAt), asc(s.id));
}
