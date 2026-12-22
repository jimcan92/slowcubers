<script lang="ts">
	import type { StoredSolve } from '#lib/timer/db.ts';
	import { formatFor, formatSolve, type SessionStats } from '#lib/timer/stats.ts';

	let {
		solves,
		stats,
		eventId,
		onpick
	}: {
		/** Oldest first. */
		solves: StoredSolve[];
		stats: SessionStats;
		eventId: string;
		onpick: (solve: StoredSolve) => void;
	} = $props();

	const STEP = 100;
	let limit = $state(STEP);
	const rows = $derived(
		solves
			.slice(-limit)
			.map((solve, i, shown) => ({ solve, index: solves.length - shown.length + i }))
			.reverse()
	);
	const grid = 'grid w-full grid-cols-[2.75rem_1.2fr_1fr_1fr] items-center gap-1 px-2 text-right';
</script>

<div class={[grid, 'pb-1 text-xs font-medium text-base-content/70']} aria-hidden="true">
	<span class="text-left">#</span><span>Time</span><span>Ao5</span><span>Ao12</span>
</div>
<ol data-testid="recent-solves">
	{#each rows as { solve, index } (solve.clientId)}
		<li>
			<button
				type="button"
				class={[
					grid,
					'min-h-9 cursor-pointer rounded-field font-mono text-sm tabular-nums hover:bg-base-300'
				]}
				aria-label="Solve {index + 1}: {formatSolve(eventId, solve)}"
				onclick={() => onpick(solve)}
			>
				<span class="text-left text-xs text-base-content/70">{index + 1}</span>
				<span class={['font-semibold', index === stats.bestAt.single && 'text-success']}>
					{formatSolve(eventId, solve)}
				</span>
				<span class="text-base-content/70">{formatFor(eventId, stats.series.ao5[index])}</span>
				<span class="text-base-content/70">{formatFor(eventId, stats.series.ao12[index])}</span>
			</button>
		</li>
	{/each}
</ol>
{#if solves.length > limit}
	<button type="button" class="btn btn-block btn-ghost btn-sm" onclick={() => (limit += STEP)}>
		Show {Math.min(STEP, solves.length - limit)} more
	</button>
{/if}
