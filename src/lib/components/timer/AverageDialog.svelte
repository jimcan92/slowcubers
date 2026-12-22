<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import Modal from '#lib/components/Modal.svelte';
	import { copyText } from '#lib/states/solve-actions.ts';
	import type { ui } from '#lib/states/ui.svelte.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { averageText, averageValue, markTrimmed, type AverageKind } from '#lib/timer/share.ts';
	import { formatFor, formatSolve } from '#lib/timer/stats.ts';
	import Moves from './Moves.svelte';
	import ScrambleModal from './ScrambleModal.svelte';

	let { pick = $bindable() }: { pick?: typeof ui.average } = $props();

	let enlarged = $state('');
	let zoomed = $state(false);

	const kind = $derived(
		(pick ? pick.key[0].toUpperCase() + pick.key.slice(1) : 'Ao5') as AverageKind
	);
	const size = $derived(Number(kind.slice(2)));
	const solves = $derived(pick ? timer.solves.slice(pick.end - size + 1, pick.end + 1) : []);
	const trimmed = $derived(markTrimmed(solves, kind));
</script>

<Modal bind:open={() => !!pick, (v) => !v && (pick = undefined)} title={kind}>
	<p class="text-center font-mono text-5xl font-bold tabular-nums" data-testid="average-value">
		{formatFor(timer.eventId, averageValue(kind, solves))}
	</p>
	{#if trimmed.some(Boolean)}
		<p class="mt-2 text-center text-sm text-base-content/70">
			Solves in brackets are the best and worst, and do not count.
		</p>
	{/if}
	<ol class="mt-4 flex flex-col divide-y divide-base-300" data-testid="average-solves">
		{#each solves as s, i (s.clientId)}
			<li class="grid grid-cols-[1.75rem_5.5rem_1fr] gap-2 py-2 font-mono text-sm">
				<span class="text-base-content/70">{i + 1}</span>
				<span class="font-semibold tabular-nums">
					{trimmed[i] ? `(${formatSolve(timer.eventId, s)})` : formatSolve(timer.eventId, s)}
				</span>
				{#if s.scramble}
					<button
						type="button"
						title="Show scramble larger"
						aria-haspopup="dialog"
						class="min-w-0 cursor-pointer rounded-field text-left break-words text-base-content/70 hover:bg-base-200"
						onclick={() => {
							enlarged = s.scramble;
							zoomed = true;
						}}
					>
						<Moves scramble={s.scramble} />
					</button>
				{/if}
			</li>
		{/each}
	</ol>
	{#snippet actions()}
		<button
			type="button"
			class="btn btn-primary"
			onclick={() => copyText(averageText(timer.eventId, kind, solves))}
		>
			<CopyIcon class="size-4" aria-hidden="true" />Copy average
		</button>
	{/snippet}
</Modal>

<ScrambleModal bind:open={zoomed} eventId={timer.eventId} scramble={enlarged} />
