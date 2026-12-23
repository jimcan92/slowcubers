import { and, eq, inArray, lte, or } from 'drizzle-orm';
import { schema, type Db } from './db/index.ts';

// Apart from friends.ts: the purge job loads this outside SvelteKit.

/** How long a request lasts, and how long after a decline the same sender's next one is dropped. */
export const REQUEST_DAYS = 30;

/**
 * Removes what the sender sees REQUEST_DAYS after sending, whatever became of the request, so the
 * moment tells them nothing. An unanswered request goes with it; a declined one stays until
 * REQUEST_DAYS after the decline. `pair`: only between these two members.
 *
 * Every transaction changes `friendships` before `friend_requests_sent`; the other order can
 * deadlock with this one.
 */
export async function expireRequests(db: Db, now: Date, pair?: string[]): Promise<void> {
	const cutoff = new Date(now.getTime() - REQUEST_DAYS * 24 * 60 * 60 * 1000);
	const sent = schema.friendRequestsSent;
	const f = schema.friendships;
	await db
		.delete(f)
		.where(
			and(
				or(
					and(eq(f.status, 'pending'), lte(f.requestedAt, cutoff)),
					and(eq(f.status, 'declined'), lte(f.respondedAt, cutoff))
				),
				pair && and(inArray(f.userA, pair), inArray(f.userB, pair))
			)
		);
	await db
		.delete(sent)
		.where(
			and(
				lte(sent.createdAt, cutoff),
				pair && and(inArray(sent.senderId, pair), inArray(sent.targetId, pair))
			)
		);
}
