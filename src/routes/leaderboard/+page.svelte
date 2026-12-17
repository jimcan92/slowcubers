<script lang="ts">
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { EVENTS } from '#lib/timer/events.ts';

	const scopes = ['Country', 'Region', 'City', 'School'] as const;
	let scope = $state<(typeof scopes)[number]>('Country');
</script>

<ComingSoon
	title="Leaderboards"
	intro="Rankings by single and average for each event, filtered to the Philippines, your region, your city or your school. They open once accounts and synced solves are live."
>
	<div role="tablist" class="tabs tabs-box w-fit">
		{#each scopes as s (s)}
			<button role="tab" class={['tab', scope === s && 'tab-active']} aria-selected={scope === s} onclick={() => (scope = s)}>{s}</button>
		{/each}
	</div>

	<div class="overflow-x-auto">
		<table class="table">
			<thead>
				<tr><th>#</th><th>Cuber</th><th>{scope}</th><th>Event</th><th>Single</th><th>Average</th></tr>
			</thead>
		</table>
	</div>
	<EmptyState icon={TrophyIcon} title="No rankings yet" body="Supported events: {EVENTS.map((e) => e.label).join(', ')}." />
</ComingSoon>
