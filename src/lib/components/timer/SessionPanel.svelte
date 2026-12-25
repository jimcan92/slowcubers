<script lang="ts">
	import { resolve } from '$app/paths';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { eventLabel } from '#lib/timer/events.ts';
	import { formatFor, type StatKey } from '#lib/timer/stats.ts';
	import SessionPicker from './SessionPicker.svelte';
	import SolveList from './SolveList.svelte';
	import StatTable from './StatTable.svelte';

	let {
		scroll = false,
		beside = false
	}: {
		/** Fill the height and scroll only the solves. */
		scroll?: boolean;
		/** With `scroll`, for a wide and low place: the solves beside the rest, and a link to the stats. */
		beside?: boolean;
	} = $props();

	function pickStat(key: StatKey, end: number) {
		if (key === 'single') ui.solve = timer.solves[end]?.clientId;
		else ui.average = { key, end };
	}
</script>

{#snippet statsLink()}
	{#if beside}<a href={resolve('/stats')} class="link text-sm">View stats</a>{/if}
{/snippet}

<!-- On short screens the solves keep some room, and whatever holds the panel scrolls. -->
<div
	class={[
		'gap-4',
		beside ? 'grid grid-cols-[5fr_6fr] grid-rows-[minmax(0,1fr)]' : 'flex flex-col',
		scroll && 'h-full min-h-0'
	]}
>
	<!-- The padding leaves room for the outline of a focused control. -->
	<div class={beside ? 'flex flex-col gap-2 overflow-y-auto p-1' : 'contents'}>
		<SessionPicker
			sessions={timer.sessions}
			value={timer.sessionId}
			onselect={(id) => timer.selectSession(id)}
			oncreate={(name) => timer.newSession(name)}
		/>
		<StatTable stats={timer.stats} pbs={timer.pbs} eventId={timer.eventId} onpick={pickStat} />
	</div>
	<div
		class={[
			'flex flex-col',
			beside ? 'pt-1' : 'border-t border-base-300 pt-3',
			scroll && !beside && 'min-h-40 flex-1'
		]}
	>
		{#if timer.solves.length}
			<div class="flex flex-wrap justify-between gap-x-2 px-2 pb-2 text-sm">
				<p class="text-base-content/70">
					{timer.stats.count - timer.stats.dnfs}/{timer.stats.count} solves · mean
					<span class="font-mono">{formatFor(timer.eventId, timer.stats.mean)}</span>
				</p>
				{@render statsLink()}
			</div>
			<div class={[scroll && 'min-h-0 flex-1 overflow-y-auto']}>
				{#key timer.sessionId}
					<SolveList
						solves={timer.solves}
						stats={timer.stats}
						pbs={timer.pbs}
						eventId={timer.eventId}
						onpick={(s) => (ui.solve = s.clientId)}
					/>
				{/key}
			</div>
		{:else}
			<div class="flex flex-col items-start gap-3 px-2" data-testid="empty">
				<p class="text-sm text-base-content/70">
					No {eventLabel(timer.eventId)} solves yet. Your times show up here.
				</p>
				<button type="button" class="btn btn-soft btn-sm" onclick={() => (ui.dialog = 'import')}>
					<DownloadIcon class="size-4" aria-hidden="true" />Import old solves
				</button>
				{@render statsLink()}
			</div>
		{/if}
	</div>
</div>
