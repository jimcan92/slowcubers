import { openMemberDb } from '#lib/timer/accounts.ts';
import { best, formatFor, resultOf } from '#lib/timer/stats.ts';
import type { EventId } from '#lib/timer/events.ts';

/**
 * A member's best single over all sessions of an event, from the solves on this device; null without
 * one. The timer only has those of the event it shows, so this reads them itself.
 */
export async function bestOnDevice(userId: string, eventId: EventId): Promise<string | null> {
	const db = openMemberDb(userId);
	try {
		const solves = await db.solves.where('eventId').equals(eventId).toArray();
		const single = best(solves.filter((s) => !s.deleted && db.shows(s)).map(resultOf));
		// Null when every solve is a DNF.
		return single == null ? null : formatFor(eventId, single);
	} finally {
		db.close();
	}
}
