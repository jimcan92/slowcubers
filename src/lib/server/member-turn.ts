import { asc, inArray, sql } from 'drizzle-orm';
import { schema, type Db } from './db/index.ts';

/** Calls of one member that may wait for the one that runs. */
export const MAX_WAITING = 4;
export const LOCK_TIMEOUT_MS = 5000;
export const STATEMENT_TIMEOUT_MS = 15_000;
/** For what Postgres cannot end itself, such as a connection that is gone without a word. */
export const TURN_TIMEOUT_MS = 60_000;

/** The member has too much going on at once: try again in a moment. */
export class MemberBusy extends Error {}

const queues = new Map<string, { calls: number; tail: Promise<unknown> }>();

/** Postgres gave up: lock_not_available, query_canceled (statement timeout), deadlock_detected. */
const GAVE_UP = ['55P03', '57014', '40P01'];

function gaveUp(e: unknown): boolean {
	// drizzle wraps the error.
	for (let err = e; err instanceof Error; err = err.cause) {
		if ('code' in err && GAVE_UP.includes(err.code as string)) return true;
	}
	return false;
}

/**
 * Runs the calls of one member one after the other. They would wait for each other in the database
 * anyway (`lockMembers`), but there each one holds a connection of the small pool.
 * `work` must set its timeouts (`limitWaits`). One process only, like the rate limits.
 * Throws MemberBusy.
 */
export async function inTurn<T>(userId: string, work: () => Promise<T>): Promise<T> {
	const queue = queues.get(userId) ?? { calls: 0, tail: Promise.resolve() };
	if (queue.calls > MAX_WAITING) throw new MemberBusy();
	queues.set(userId, queue);
	queue.calls++;
	const mine = queue.tail.then(() => withDeadline(work()));
	queue.tail = mine.catch(() => {});
	try {
		return await mine;
	} catch (e) {
		throw gaveUp(e) ? new MemberBusy() : e;
	} finally {
		if (--queue.calls === 0) queues.delete(userId);
	}
}

/** The next call may start after: should this one still finish, the row lock keeps them apart. */
export async function withDeadline<T>(work: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new MemberBusy()), TURN_TIMEOUT_MS);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

/** Test helper. */
export const _queueCount = () => queues.size;

/** For the rest of the transaction: how long a statement may wait for a lock, and take. */
export async function limitWaits(tx: Db): Promise<void> {
	await tx.execute(sql`select set_config('lock_timeout', ${String(LOCK_TIMEOUT_MS)}, true),
		set_config('statement_timeout', ${String(STATEMENT_TIMEOUT_MS)}, true)`);
}

/**
 * Locks members for the rest of the transaction, always in the same order. Two crossing friend
 * requests, or a sync and the backfill, then run one after the other. Not `for update`: that would
 * also wait for every insert that references the member.
 */
export async function lockMembers(tx: Db, ids: string[]): Promise<void> {
	await tx
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(inArray(schema.user.id, ids))
		.orderBy(asc(schema.user.id))
		.for('no key update');
}
