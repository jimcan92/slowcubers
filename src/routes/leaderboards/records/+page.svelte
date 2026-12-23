<script lang="ts">
	import Icon from '@lucide/svelte/icons/award';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import RankTabs from '#lib/components/RankTabs.svelte';
	import RecordList, {
		RECORD_SCOPE as SCOPES,
		type RecordVideoChoice
	} from '#lib/components/RecordList.svelte';
	import RecordVideo from '#lib/components/RecordVideo.svelte';

	let { data } = $props();

	const TYPES = [
		{ id: 'single', label: 'Single' },
		{ id: 'average', label: 'Average' }
	] as const;

	let video = $state({ title: '', youtubeId: '' });
	let open = $state(false);
	function play(choice: RecordVideoChoice) {
		video = choice;
		open = true;
	}
</script>

<svelte:head><title>WCA records · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div>
		<PageTitle />
		<p class="max-w-prose text-base-content/70">
			Current world, Asian and Philippine records in official World Cube Association competitions.
		</p>
	</div>

	<RankTabs current="records" />

	{#if data.events.length === 0}
		<EmptyState
			icon={Icon}
			title="No records yet"
			body="They show here after the first update from the World Cube Association."
		/>
	{/if}

	{#each data.events as event, i (event.id)}
		<!-- The first event starts open, so the page shows what is inside. -->
		<details
			class="collapse-arrow collapse border border-base-300"
			open={i === 0}
			data-testid="record-{event.id}"
		>
			<summary class="collapse-title">
				<h2 class="text-lg font-semibold">{event.name}</h2>
				<p class="flex flex-wrap gap-x-4 text-sm text-base-content/70">
					{#each event.single.filter((r) => r.scope !== 'asia') as record (record.scope)}
						<span>
							{SCOPES[record.scope]}
							<span class="font-mono font-semibold text-base-content">{record.result}</span>
						</span>
					{/each}
				</p>
			</summary>
			<div class="collapse-content grid gap-4 md:grid-cols-2 md:gap-8">
				{#each TYPES as type (type.id)}
					{#if event[type.id].length > 0}
						<div>
							<h3 class="text-sm font-medium text-base-content/70">{type.label}</h3>
							<RecordList
								eventId={event.id}
								eventName={event.name}
								type={type.id}
								records={event[type.id]}
								onplay={play}
							/>
						</div>
					{/if}
				{/each}
			</div>
		</details>
	{/each}

	{#if data.attribution}
		<p class="text-xs text-base-content/60" data-testid="wca-attribution">{data.attribution}</p>
	{/if}
</section>

<RecordVideo bind:open title={video.title} youtubeId={video.youtubeId} />
