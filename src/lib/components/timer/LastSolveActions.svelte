<script lang="ts">
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import type { Penalty } from '#lib/timer/machine.ts';

	let {
		solve,
		label = 'Last solve',
		onpenalty,
		ondelete
	}: {
		solve: StoredSolve;
		label?: string;
		onpenalty: (penalty: Penalty) => void;
		ondelete: () => void;
	} = $props();

	const toggle = (p: Penalty) => onpenalty(solve.penalty === p ? 'none' : p);
</script>

<div class="flex justify-center gap-2" role="group" aria-label={label}>
	<button
		type="button"
		class={['btn min-w-14', solve.penalty === 'plus2' ? 'btn-warning' : 'btn-soft']}
		aria-pressed={solve.penalty === 'plus2'}
		onclick={() => toggle('plus2')}
	>
		+2
	</button>
	<button
		type="button"
		class={['btn min-w-14', solve.penalty === 'dnf' ? 'btn-error' : 'btn-soft']}
		aria-pressed={solve.penalty === 'dnf'}
		onclick={() => toggle('dnf')}
	>
		DNF
	</button>
	<button type="button" class="btn btn-soft" onclick={ondelete}>
		<Trash2Icon class="size-4" aria-hidden="true" />Delete
	</button>
</div>
