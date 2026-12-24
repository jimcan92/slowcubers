import { USER_HEADER } from '#lib/sync/client.ts';

const EVERY_MS = 60_000;

/** Friend requests waiting for an answer, for the badge on "Me" and "More". */
class FriendRequests {
	count = $state(0);
	private userId: string | null = null;
	private checkedAt = 0;

	/** Asks the server, at most once a minute for the same member. */
	async check(userId: string | null): Promise<void> {
		const now = Date.now();
		if (userId === this.userId && now - this.checkedAt < EVERY_MS) return;
		if (userId !== this.userId) this.count = 0;
		this.userId = userId;
		if (!userId || navigator.onLine === false) return;
		this.checkedAt = now;
		try {
			const res = await fetch('/api/friends/requests', { headers: { [USER_HEADER]: userId } });
			if (!res.ok) return;
			const { count } = (await res.json()) as { count: number };
			// Another member may have logged in, or /friends given a newer number, while this ran.
			if (this.userId === userId && this.checkedAt === now) this.count = count;
		} catch {
			// Offline: the badge can wait.
		}
	}

	/** The number the Friends page just showed. */
	set(userId: string, count: number) {
		this.userId = userId;
		this.checkedAt = Date.now();
		this.count = count;
	}
}

export const friendRequests = new FriendRequests();
