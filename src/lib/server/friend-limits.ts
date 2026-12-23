import { REQUESTS_PER_DAY } from './friends.ts';
import { rateLimit } from './http.ts';

/** Why this member must wait before another friend request, or null. Every try counts, so handles cannot be tried in bulk. */
export function allowRequest(userId: string): string | null {
	const { ok } = rateLimit(`friend-request:${userId}`, REQUESTS_PER_DAY, 24 * 60 * 60 * 1000);
	return ok ? null : `You can send ${REQUESTS_PER_DAY} friend requests a day. Try again tomorrow.`;
}

export function allowAction(userId: string): string | null {
	const { ok } = rateLimit(`friend-action:${userId}`, 60, 60_000);
	return ok ? null : 'That was a lot at once. Wait a minute and try again.';
}
