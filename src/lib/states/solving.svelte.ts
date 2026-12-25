import type { Penalty, Phase, SolveResult } from '#lib/timer/machine.ts';
import { getScramble, prefetchScramble } from '#lib/timer/scrambler.ts';
import { formatSolve } from '#lib/timer/stats.ts';
import { deleteSolve } from './solve-actions.ts';
import { timer } from './timer.svelte.ts';
import { toasts } from './toast.svelte.ts';
import { ui } from './ui.svelte.ts';

/**
 * The scramble of a page that times solves, and the solve just done. One for each page, made while
 * its component is set up, as it follows the event of the timer.
 */
export class Solving {
	/** Empty until it is made. */
	scramble = $state('');
	loading = $state(false);
	/** Scrambles skipped since the last solve, to go back to. */
	#skipped = $state.raw<string[]>([]);
	#solveId = $state<string>();
	/** Each scramble asked for has a number, so only the latest one counts. */
	#run = 0;
	#madeFor = '';

	readonly hasPrevious = $derived(this.#skipped.length > 0);
	/** The solve on display, once it is saved and until it is deleted. */
	readonly #solve = $derived(
		this.#solveId && timer.last?.clientId === this.#solveId ? timer.last : undefined
	);
	/** Its result with any penalty given since. */
	readonly stoppedText = $derived(this.#solve && formatSolve(timer.eventId, this.#solve));
	/** Records it beat; undefined until it is saved and they are known. */
	readonly records = $derived.by(() => {
		if (!this.#solveId || !timer.beaten) return undefined;
		return this.#solve ? timer.beaten : { pbs: [], session: [] };
	});

	constructor() {
		// Whatever changed the event (the picker, an import): a new scramble, and no old result.
		$effect(() => {
			if (!timer.loaded || timer.eventId === this.#madeFor) return;
			this.#madeFor = timer.eventId;
			this.#solveId = undefined;
			this.#skipped = [];
			void this.#next();
		});
	}

	async #next() {
		const run = ++this.#run;
		const eventId = timer.eventId;
		this.scramble = '';
		this.loading = true;
		try {
			const s = await getScramble(eventId);
			if (run === this.#run) this.scramble = s;
		} catch {
			if (run === this.#run)
				toasts.show('Could not generate a scramble. Try again.', { kind: 'error' });
		} finally {
			if (run === this.#run) this.loading = false;
		}
	}

	/** Another one instead of this one, which was not solved. */
	readonly skip = () => {
		if (this.scramble) this.#skipped = [...this.#skipped, this.scramble];
		void this.#next();
	};

	readonly previous = () => {
		const before = this.#skipped.at(-1);
		if (!before) return;
		// Drops the one that may still be on its way.
		this.#run++;
		this.loading = false;
		this.scramble = before;
		this.#skipped = this.#skipped.slice(0, -1);
	};

	/** For every phase of the timer. */
	onphase(p: Phase) {
		ui.focus = p === 'inspecting' || p === 'holding' || p === 'ready' || p === 'running';
		// Make the next scramble while the user solves, so it shows as soon as they stop.
		if (p === 'running') prefetchScramble(timer.eventId);
	}

	/** Whether the solve was saved. */
	async save(result: SolveResult, source: 'timer' | 'manual' = 'timer') {
		const used = this.scramble;
		this.#solveId = undefined;
		// A solved scramble never comes back.
		this.#skipped = [];
		void this.#next();
		try {
			const solve = await timer.addSolve(result, used, source);
			this.#solveId = solve.clientId;
			return true;
		} catch {
			toasts.show('Could not save the solve in this browser.', { kind: 'error' });
			return false;
		}
	}

	/** Alt shortcuts only, so a key slammed to stop the timer never edits a solve. */
	shortcut(e: KeyboardEvent) {
		if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.defaultPrevented) return;
		if (ui.focus || !timer.loaded || document.querySelector('dialog[open]')) return;
		if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
		const penalty = (p: Penalty) => timer.last && void timer.setPenalty(timer.last.clientId, p);
		const run: Record<string, () => unknown> = {
			KeyN: () => !this.loading && this.skip(),
			Digit1: () => penalty('none'),
			Digit2: () => penalty('plus2'),
			Digit3: () => penalty('dnf'),
			KeyZ: () => timer.last && deleteSolve(timer.last.clientId)
		};
		if (!run[e.code]) return;
		e.preventDefault();
		run[e.code]();
	}
}
