<script lang="ts">
	import Icon from '@lucide/svelte/icons/award';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import PlayIcon from '@lucide/svelte/icons/play';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RankTabs from '#lib/components/RankTabs.svelte';
	import RecordVideo from '#lib/components/RecordVideo.svelte';

	let { data } = $props();

	const SCOPES = { world: 'World', asia: 'Asia', ph: 'Philippines' } as const;
	const TYPES = [
		{ id: 'single', label: 'Single' },
		{ id: 'average', label: 'Average' }
	] as const;

	let video = $state({ title: '', youtubeId: '' });
	let open = $state(false);
</script>

<svelte:head><title>WCA records · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div>
		<h1 class="text-2xl font-bold">WCA records</h1>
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
							<ul class="divide-y divide-base-300">
								{#each event[type.id] as record (record.scope)}
									{@const title = `${event.name} ${type.id}, ${SCOPES[record.scope]} record: ${record.result}`}
									<li
										class="flex min-h-14 items-center gap-3 py-2"
										data-testid="record-{event.id}-{type.id}-{record.scope}"
									>
										<div class="w-22 shrink-0 text-sm text-base-content/70">
											{SCOPES[record.scope]}
										</div>
										<div class="min-w-0 flex-1">
											<div class="font-mono font-semibold">{record.result}</div>
											{#each record.holders as holder (holder.wcaId)}
												<div class="text-sm">
													<a
														class="link"
														href={holder.personUrl}
														target="_blank"
														rel="noopener noreferrer"
													>
														{holder.name}<ExternalLinkIcon
															class="ml-1 inline size-3"
															aria-hidden="true"
														/>
													</a>
													{#if record.scope !== 'ph'}
														<span class="text-base-content/70">{holder.country}</span>
													{/if}
												</div>
											{:else}
												<div class="text-sm text-base-content/70">
													Name follows after the next WCA export
												</div>
											{/each}
										</div>
										{#if record.youtubeId}
											{@const youtubeId = record.youtubeId}
											<button
												type="button"
												class="btn btn-circle btn-primary"
												aria-label="Play video: {title}"
												onclick={() => {
													video = { title, youtubeId };
													open = true;
												}}
											>
												<PlayIcon class="size-5" aria-hidden="true" />
											</button>
										{/if}
									</li>
								{/each}
							</ul>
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
