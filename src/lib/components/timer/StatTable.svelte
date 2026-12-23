<script lang="ts">
	import {
		formatFor,
		newestMark,
		type PbPoint,
		STAT_KEYS,
		type SessionStats,
		type StatKey
	} from '#lib/timer/stats.ts';

	let {
		stats,
		pbs,
		eventId,
		onpick
	}: {
		stats: SessionStats;
		/** PBs of the event that were set here; undefined until known. */
		pbs?: PbPoint[];
		eventId: string;
		/** Open the solves behind a number; `end` is the index of the last one. */
		onpick: (key: StatKey, end: number) => void;
	} = $props();

	const LABEL: Record<StatKey, string> = {
		single: 'Single',
		mo3: 'Mo3',
		ao5: 'Ao5',
		ao12: 'Ao12',
		ao50: 'Ao50',
		ao100: 'Ao100'
	};
	/** Long averages show up once there are enough solves. */
	const rows = $derived(
		STAT_KEYS.filter((k) => !['ao50', 'ao100'].includes(k) || stats[k].current !== undefined)
	);
</script>

{#snippet cell(key: StatKey, which: 'current' | 'best', end: number | undefined)}
	{@const mark = newestMark(stats, pbs, key)}
	{#if end === undefined || stats[key][which] === undefined}
		<span class="px-2 text-base-content/70">–</span>
	{:else}
		<button
			type="button"
			class="btn h-auto min-h-0 px-2 py-1 font-mono text-base font-semibold tabular-nums btn-ghost"
			onclick={() => onpick(key, end)}
		>
			<span class="sr-only">{which} {LABEL[key]}</span>
			<span class={[mark === 'pb' && 'pb-best', mark === 'session' && 'session-best']}>
				{formatFor(eventId, stats[key][which])}
			</span>
			{#if mark}<span class="sr-only">{mark === 'pb' ? 'new PB' : 'new session best'}</span>{/if}
		</button>
	{/if}
{/snippet}

<table class="w-full text-right" data-testid="stat-table">
	<thead class="text-xs text-base-content/70">
		<tr>
			<th scope="col"><span class="sr-only">Statistic</span></th>
			<th scope="col" class="px-2 font-medium">Current</th>
			<th scope="col" class="px-2 font-medium">Best</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as key (key)}
			<tr>
				<th scope="row" class="text-left text-sm font-medium text-base-content/70">{LABEL[key]}</th>
				<td>{@render cell(key, 'current', stats.count ? stats.count - 1 : undefined)}</td>
				<td>{@render cell(key, 'best', stats.bestAt[key])}</td>
			</tr>
		{/each}
	</tbody>
</table>
