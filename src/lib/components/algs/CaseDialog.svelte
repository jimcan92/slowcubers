<script lang="ts">
	import { resolve } from '$app/paths';
	import type { AlgCase } from '#lib/algs/sets.ts';
	import Modal from '#lib/components/Modal.svelte';
	import Moves from '#lib/components/timer/Moves.svelte';
	import { practice } from '#lib/states/practice.svelte.ts';
	import { averageOf, best, formatResult, mean, resultOf } from '#lib/timer/stats.ts';
	import CaseImage from './CaseImage.svelte';

	/** The dialog is open while there is a case. */
	let { case: shown = $bindable() }: { case?: AlgCase } = $props();

	const results = $derived(practice.solves.filter((s) => s.caseId === shown?.id).map(resultOf));
	const times = $derived([
		['Count', String(results.length)],
		['Best', formatResult(best(results))],
		['Mean', formatResult(mean(results))],
		['Ao5', formatResult(averageOf(results, 5))]
	]);
</script>

<Modal bind:open={() => !!shown, (open) => !open && (shown = undefined)} title={shown?.name ?? ''}>
	{#if shown}
		<div class="flex flex-col gap-4">
			<CaseImage case={shown} class="size-40 self-center" />
			<section class="flex flex-col gap-2">
				<h3 class="font-semibold">Algorithms</h3>
				<ol class="flex flex-col gap-2">
					{#each shown.algs as alg (alg)}
						<li class="rounded-field bg-base-200 px-3 py-2 font-mono"><Moves scramble={alg} /></li>
					{/each}
				</ol>
			</section>
			{#if results.length}
				<section class="flex flex-col gap-2">
					<h3 class="font-semibold">Your practice times</h3>
					<dl class="grid grid-cols-4 gap-2 text-center" data-testid="case-times">
						{#each times as [label, value] (label)}
							<div class="rounded-field bg-base-200 py-2">
								<dt class="text-xs text-base-content/70">{label}</dt>
								<dd class="font-mono font-semibold tabular-nums">{value}</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		<!-- On the practice page itself the link does not leave the page, so the dialog must close. -->
		<a
			class="btn btn-primary"
			href={resolve(`/practice?case=${shown?.id}`)}
			onclick={() => (shown = undefined)}
		>
			Practice this case
		</a>
	{/snippet}
</Modal>
