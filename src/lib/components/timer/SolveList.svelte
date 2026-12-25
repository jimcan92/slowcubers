<script lang="ts">
	import MessageSquareIcon from '@lucide/svelte/icons/message-square';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import {
		formatFor,
		formatSolve,
		PB_LABEL,
		type PbKind,
		type PbPoint,
		type SessionStats
	} from '#lib/timer/stats.ts';

	let {
		solves,
		stats,
		pbs,
		eventId,
		onpick
	}: {
		/** Oldest first. */
		solves: StoredSolve[];
		stats: SessionStats;
		/** PBs of the event that were set here; undefined until known. */
		pbs?: PbPoint[];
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
	/** The last record of each kind in the session is its best. */
	const best = $derived(new Map(pbs && stats.pbs.map((p) => [p.kind, p.index])));
	const pbCells = $derived(new Set(pbs?.map((p) => p.kind + p.index)));
	const KINDS = Object.keys(PB_LABEL) as PbKind[];

	function recordText(index: number) {
		const names = (kinds: PbKind[]) => kinds.map((k) => PB_LABEL[k]).join(', ');
		const isPb = (k: PbKind) => pbCells.has(k + index);
		const pb = KINDS.filter(isPb);
		const session = KINDS.filter((k) => best.get(k) === index && !isPb(k));
		return (
			(pb.length ? `, PB: ${names(pb)}` : '') +
			(session.length ? `, session best: ${names(session)}` : '')
		);
	}
	// The number gives way to times over ten minutes, also beside a scrollbar.
	const grid =
		'grid w-full grid-cols-[minmax(1.625rem,2.75rem)_1.2fr_1fr_1fr] items-center gap-1 px-2 text-right';
</script>

{#snippet cell(kind: PbKind, index: number, text: string)}
	{@const pb = pbCells.has(kind + index)}
	{@const top = best.get(kind) === index}
	<span
		class={[
			(pb || top || kind === 'single') && 'font-semibold',
			pb && (top ? 'pb-best' : 'text-success'),
			!pb && top && 'session-best',
			!pb && !top && kind !== 'single' && 'text-base-content/70'
		]}
	>
		{text}
	</span>
{/snippet}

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
				aria-label="Solve {index + 1}: {formatSolve(eventId, solve)}{recordText(
					index
				)}{solve.comment ? ', has a comment' : ''}"
				onclick={() => onpick(solve)}
			>
				<span class="flex items-center gap-0.5 text-xs text-base-content/70">
					{index + 1}
					{#if solve.comment}<MessageSquareIcon class="size-3 shrink-0" aria-hidden="true" />{/if}
				</span>
				{@render cell('single', index, formatSolve(eventId, solve))}
				{@render cell('ao5', index, formatFor(eventId, stats.series.ao5[index]))}
				{@render cell('ao12', index, formatFor(eventId, stats.series.ao12[index]))}
			</button>
		</li>
	{/each}
</ol>
{#if solves.length > limit}
	<button type="button" class="btn btn-block btn-ghost btn-sm" onclick={() => (limit += STEP)}>
		Show {Math.min(STEP, solves.length - limit)} more
	</button>
{/if}
