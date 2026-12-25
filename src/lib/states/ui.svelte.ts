import type { Snippet } from 'svelte';
import type { StatKey } from '#lib/timer/stats.ts';

class UiState {
	/** Phones: the solves take the timer's place. Never saved, unlike the desktop panel setting. */
	panel = $state(false);
	/** True from inspection to the stop: everything but the timer is hidden. */
	focus = $state(false);
	/** Controls a page puts in the phone header, in place of the brand. */
	toolbar = $state.raw<Snippet>();
	/**
	 * Set by the timer page: a touch turned out to be a swipe, so undo what its press started.
	 * False when the timer keeps the touch.
	 */
	yieldPress?: () => boolean;
	dialog = $state<'settings' | 'import' | null>(null);
	/** Client id of the solve whose details are open. */
	solve = $state<string>();
	/** Asks before a solve is deleted; the text stays while the dialog fades out. */
	deleting = $state({ open: false, text: '', run: () => {} });
	/** The average whose solves are open; `end` is the index of its last solve. */
	average = $state.raw<{ key: Exclude<StatKey, 'single'>; end: number }>();
}

export const ui = new UiState();
