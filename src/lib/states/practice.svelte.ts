import {
	claimPractice,
	openPracticeDb,
	type PracticeDb,
	type PracticeSolve
} from '#lib/algs/practice-db.ts';
import type { Penalty, SolveResult } from '#lib/timer/machine.ts';
import { canHave } from '#lib/timer/stats.ts';

/** Whose times are shown, and the database they are in. */
interface Account {
	userId: string | null;
	db: PracticeDb;
	loading: Promise<void>;
}

const byDate = (a: PracticeSolve, b: PracticeSolve) => a.createdAt - b.createdAt;

/** The practice times of the account. Never synced, and apart from the solves of the timer. */
export class PracticeState {
	/** Of every case, oldest first. */
	solves = $state.raw<PracticeSolve[]>([]);

	private account: Account | undefined;

	constructor(private openDb: (userId: string | null) => PracticeDb = openPracticeDb) {}

	/**
	 * Show the times of a member (logged in with a profile), or the logged-out ones for `null`. What
	 * is on screen goes at once; from here on, everything is saved for the new account. Rejects when
	 * the database cannot be opened.
	 */
	async setAccount(userId: string | null): Promise<void> {
		if (this.account?.userId === userId) return this.account.loading;
		this.solves = [];
		const account: Account = { userId, db: this.openDb(userId), loading: Promise.resolve() };
		this.account = account;
		account.loading = this.load(account);
		return account.loading;
	}

	private async load(account: Account) {
		const { userId, db } = account;
		if (userId) {
			const shared = this.openDb(null);
			try {
				await claimPractice(shared, db);
			} catch {
				// The times stay where they are and are retried next load.
			} finally {
				shared.close();
			}
		}
		await this.read(account);
	}

	private async read(account: Account) {
		const before = this.solves;
		const rows = await account.db.solves.orderBy('createdAt').toArray();
		if (account !== this.account) return;
		// Times saved while reading may be missing in what was read.
		const added = this.solves.filter(
			(s) => !before.includes(s) && !rows.some((r) => r.id === s.id)
		);
		this.solves = [...rows, ...added];
	}

	/** Resolves when the times of the current account are loaded, and rejects when they cannot be. */
	async init(): Promise<void> {
		await this.current.loading;
	}

	/**
	 * Methods read this once, before their first `await`, so a switch of account in between cannot
	 * send a change to the wrong database.
	 */
	private get current(): Account {
		if (!this.account) throw new Error('PracticeState.setAccount() was not called');
		return this.account;
	}

	async add(
		caseId: string,
		{ timeMs, penalty }: Pick<SolveResult, 'timeMs' | 'penalty'>,
		scramble: string
	): Promise<PracticeSolve> {
		const account = this.current;
		const solve: PracticeSolve = {
			id: crypto.randomUUID(),
			caseId,
			timeMs: Math.round(timeMs),
			penalty,
			scramble,
			createdAt: Date.now()
		};
		await account.db.solves.add(solve);
		if (account === this.account) this.solves = [...this.solves, solve];
		return solve;
	}

	/** Rejects when the time is not there any more. Nothing happens when it cannot have the penalty. */
	async setPenalty(id: string, penalty: Penalty): Promise<void> {
		const account = this.current;
		const solve = this.solves.find((s) => s.id === id);
		if (solve && !canHave(solve, penalty)) return;
		// A list still on its way may have been read before this change.
		await account.loading.catch(() => {});
		await this.edit(account, id, (db) => db.solves.update(id, { penalty }));
		if (account !== this.account) return;
		this.solves = this.solves.map((s) => (s.id === id ? { ...s, penalty } : s));
	}

	/**
	 * Gives back the way to undo it, also after a switch to another account. Rejects when the time is
	 * not there any more.
	 */
	async remove(id: string): Promise<() => Promise<void>> {
		const account = this.current;
		await account.loading.catch(() => {});
		const solve = await this.edit(account, id, (db) => db.solves.delete(id));
		if (account === this.account) this.solves = this.solves.filter((s) => s.id !== id);
		return async () => {
			await account.db.solves.put(solve);
			if (account !== this.account || this.solves.some((s) => s.id === id)) return;
			this.solves = [...this.solves, solve].sort(byDate);
		};
	}

	/**
	 * Change a saved time, and give it as it was. Another tab may have deleted it, or moved it at a
	 * login: then nothing is changed and the list is read again.
	 */
	private async edit(
		account: Account,
		id: string,
		change: (db: PracticeDb) => PromiseLike<unknown>
	): Promise<PracticeSolve> {
		const { db } = account;
		const solve = await db.transaction('rw', db.solves, async () => {
			const found = await db.solves.get(id);
			if (found) await change(db);
			return found;
		});
		if (solve) return solve;
		await this.read(account).catch(() => {});
		throw new Error('This time is not saved here any more');
	}
}

export const practice = new PracticeState();
