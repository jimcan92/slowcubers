<script lang="ts">
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { EVENTS } from '#lib/timer/events.ts';

	const scopes = ['Country', 'Region', 'City', 'School'] as const;
	let scope = $state<string>('Country');
</script>

<ComingSoon
	title="Leaderboards"
	intro="Rankings by single and average for each event, filtered to the Philippines, your region, your city or your school. They open once accounts and synced solves are live."
>
	<ToggleGroup.Root type="single" variant="outline" bind:value={() => scope, (v) => (scope = v || scope)}>
		{#each scopes as s (s)}
			<ToggleGroup.Item value={s}>{s}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>

	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head>#</Table.Head>
				<Table.Head>Cuber</Table.Head>
				<Table.Head>{scope}</Table.Head>
				<Table.Head>Event</Table.Head>
				<Table.Head>Single</Table.Head>
				<Table.Head>Average</Table.Head>
			</Table.Row>
		</Table.Header>
	</Table.Root>
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><TrophyIcon /></Empty.Media>
			<Empty.Title>No rankings yet</Empty.Title>
			<Empty.Description>Supported events: {EVENTS.map((e) => e.label).join(', ')}.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
</ComingSoon>
