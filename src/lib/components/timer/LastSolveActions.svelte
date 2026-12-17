<script lang="ts">
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import type { Penalty } from '#lib/timer/machine.ts';

	let {
		solve,
		onpenalty,
		ondelete
	}: {
		solve: StoredSolve;
		onpenalty: (penalty: Penalty) => void;
		ondelete: () => void;
	} = $props();

	const toggle = (p: Penalty) => onpenalty(solve.penalty === p ? 'none' : p);

	/** After a mouse/touch click, give Space back to the timer. */
	function blurOnPointer(e: MouseEvent) {
		if (e.detail > 0) (e.currentTarget as HTMLElement).blur();
	}
</script>

<div class="join self-center" role="group" aria-label="Last solve">
	<button
		type="button"
		class={[
			'btn join-item min-h-11 min-w-11',
			solve.penalty === 'plus2' ? 'btn-warning' : 'btn-outline'
		]}
		aria-pressed={solve.penalty === 'plus2'}
		onclick={(e) => {
			toggle('plus2');
			blurOnPointer(e);
		}}
	>
		+2
	</button>
	<button
		type="button"
		class={[
			'btn join-item min-h-11 min-w-11',
			solve.penalty === 'dnf' ? 'btn-error' : 'btn-outline'
		]}
		aria-pressed={solve.penalty === 'dnf'}
		onclick={(e) => {
			toggle('dnf');
			blurOnPointer(e);
		}}
	>
		DNF
	</button>
	<button
		type="button"
		class="btn btn-outline join-item min-h-11 min-w-11"
		onclick={(e) => {
			ondelete();
			blurOnPointer(e);
		}}
	>
		<Trash2Icon class="size-4" />Delete
	</button>
</div>
