import { Dexie, type Table } from 'dexie';
import type { Penalty } from '#lib/timer/machine.ts';

export interface PracticeSolve {
	id: string;
	/** See AlgCase.id. */
	caseId: string;
	/** Raw time in ms before penalties. */
	timeMs: number;
	penalty: Penalty;
	scramble: string;
	createdAt: number;
}

/**
 * Practice times: a database of their own, so they can never reach the solves, the sync or the
 * ranks. One per account, like the solves (see accounts.ts).
 */
export class PracticeDb extends Dexie {
	solves!: Table<PracticeSolve, string>;

	constructor(name: string) {
		super(name);
		this.version(1).stores({ solves: 'id, createdAt' });
	}
}

export function practiceDbName(userId: string | null): string {
	return userId ? `slowcubers-practice-user-${userId}` : 'slowcubers-practice';
}

export function openPracticeDb(userId: string | null): PracticeDb {
	return new PracticeDb(practiceDbName(userId));
}

/**
 * Move the times made logged out into the member's database. As with the solves: the shared one stays
 * locked meanwhile, and the member's copy is committed before the shared rows go, so after a crash
 * the move just runs again.
 */
export async function claimPractice(shared: PracticeDb, member: PracticeDb): Promise<number> {
	return shared.transaction('rw', shared.solves, async () => {
		const rows = await shared.solves.toArray();
		if (!rows.length) return 0;
		const ids = rows.map((r) => r.id);
		await Dexie.waitFor(
			member.transaction('rw', member.solves, async () => {
				// What the member already has is at least as new, so it is kept.
				const existing = await member.solves.bulkGet(ids);
				await member.solves.bulkAdd(rows.filter((_, i) => !existing[i]));
			})
		);
		await shared.solves.bulkDelete(ids);
		return rows.length;
	});
}
