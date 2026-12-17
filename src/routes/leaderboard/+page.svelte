<script lang="ts">
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import { EVENTS } from '#lib/timer/events.ts';

	const scopes = ['Country', 'Region', 'City', 'School'] as const;
	let scope = $state<(typeof scopes)[number]>('Country');
</script>

<ComingSoon
	title="Leaderboards"
	intro="Rankings by single and average for each event, filtered to the Philippines, your region, your city or your school. They open once accounts and synced solves are live."
>
	<div class="flex flex-wrap gap-2" role="tablist">
		{#each scopes as s (s)}
			<button role="tab" aria-selected={scope === s} class={scope === s ? 'btn-primary' : 'btn-secondary'} onclick={() => (scope = s)}>{s}</button>
		{/each}
	</div>
	<div class="card overflow-x-auto">
		<table class="w-full text-sm">
			<thead class="muted text-left">
				<tr><th class="p-3">#</th><th class="p-3">Cuber</th><th class="p-3">{scope}</th><th class="p-3">Event</th><th class="p-3">Single</th><th class="p-3">Average</th></tr>
			</thead>
			<tbody>
				<tr><td colspan="6" class="muted p-6 text-center">No rankings yet. Supported events: {EVENTS.map((e) => e.label).join(', ')}.</td></tr>
			</tbody>
		</table>
	</div>
</ComingSoon>
