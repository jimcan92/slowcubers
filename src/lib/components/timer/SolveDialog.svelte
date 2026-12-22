<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import Modal from '#lib/components/Modal.svelte';
	import { copyText, deleteSolve } from '#lib/states/solve-actions.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { solveText } from '#lib/timer/share.ts';
	import { formatSolve } from '#lib/timer/stats.ts';
	import LastSolveActions from './LastSolveActions.svelte';
	import Moves from './Moves.svelte';
	import ScramblePreview from './ScramblePreview.svelte';

	let { id = $bindable() }: { id?: string } = $props();

	// Read live, so a penalty change shows at once.
	const index = $derived(id ? timer.solves.findIndex((s) => s.clientId === id) : -1);
	const solve = $derived(timer.solves[index]);
	const SOURCE = { manual: 'Typed in', import: 'Imported', offline: 'Offline', timer: '' };

	const when = (t: number) =>
		new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Modal bind:open={() => !!solve, (v) => !v && (id = undefined)} title="Solve {index + 1}">
	{#if solve}
		<div class="flex flex-col gap-4">
			<div class="text-center">
				<p class="font-mono text-5xl font-bold tabular-nums" data-testid="solve-time">
					{formatSolve(timer.eventId, solve)}
				</p>
				<p class="mt-2 text-sm text-base-content/70">
					{when(solve.createdAt)}{SOURCE[solve.source] ? ` · ${SOURCE[solve.source]}` : ''}
				</p>
			</div>
			<LastSolveActions
				{solve}
				label="This solve"
				onpenalty={(p) => timer.setPenalty(solve.clientId, p)}
				ondelete={() => {
					const target = solve.clientId;
					id = undefined;
					deleteSolve(target);
				}}
			/>
			{#if solve.scramble}
				<p class="rounded-box bg-base-200 p-3 text-center font-mono break-words">
					<Moves scramble={solve.scramble} />
				</p>
				<ScramblePreview eventId={timer.eventId} scramble={solve.scramble} />
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		<button
			type="button"
			class="btn btn-primary"
			onclick={() => copyText(solveText(timer.eventId, solve))}
		>
			<CopyIcon class="size-4" aria-hidden="true" />Copy solve
		</button>
	{/snippet}
</Modal>
