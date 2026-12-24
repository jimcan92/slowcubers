import { getCaseScramble, prefetchCaseScramble } from '#lib/algs/case-scrambler.ts';
import { Rounds } from '#lib/algs/rounds.ts';
import { toasts } from './toast.svelte.ts';

/** The case to practise now, with a scramble for it, and the one after it. */
export class PracticeCases {
	caseId = $state<string>();
	/** Empty until it is made. */
	scramble = $state('');
	loading = $state(false);

	private rounds = new Rounds([]);
	/** Drawn early, to make its scramble during the solve. */
	private upcoming: string | undefined;
	/** Each scramble asked for has a number, so only the latest one counts. */
	private run = 0;

	/** The case on screen stays while it is picked; anything on its way for another is dropped. */
	pick(ids: string[]): void {
		this.rounds.setCases(ids);
		this.upcoming = undefined;
		if (!this.caseId || !ids.includes(this.caseId)) void this.next();
	}

	async next(): Promise<void> {
		const run = ++this.run;
		const caseId = this.upcoming ?? this.rounds.next();
		this.upcoming = undefined;
		this.caseId = caseId;
		this.scramble = '';
		this.loading = !!caseId;
		if (!caseId) return;
		try {
			const scramble = await getCaseScramble(caseId);
			if (run === this.run) this.scramble = scramble;
		} catch {
			if (run === this.run)
				toasts.show('Could not generate a scramble. Try again.', { kind: 'error' });
		} finally {
			if (run === this.run) this.loading = false;
		}
	}

	/** Make the next scramble in the background, so it shows as soon as the solve ends. */
	prepare(): void {
		this.upcoming ??= this.rounds.next();
		if (this.upcoming) prefetchCaseScramble(this.upcoming);
	}

	/** The page is gone: what still arrives is ignored. */
	stop(): void {
		this.run++;
	}
}
