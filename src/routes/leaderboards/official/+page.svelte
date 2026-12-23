<script lang="ts">
	import Icon from '@lucide/svelte/icons/award';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import { resolve } from '$app/paths';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import RankTabs from '#lib/components/RankTabs.svelte';
	import RecordList from '#lib/components/RecordList.svelte';
	import RecordVideo from '#lib/components/RecordVideo.svelte';

	let { data } = $props();
	const r = $derived(data.ranking);
	const world = $derived(r?.query.scope === 'world');
	const type = $derived(r?.query.type === 'average' ? 'average' : 'single');
	const eventName = $derived(r?.events.find((e) => e.id === r.query.event)?.name ?? '');
	const me = $derived(data.me);
	const myPage = $derived(
		me?.page && r
			? `${resolve('/leaderboards/official')}?scope=${r.query.scope}&event=${r.query.event}&type=${type}&page=${me.page}`
			: undefined
	);

	let video = $state({ title: '', youtubeId: '' });
	let open = $state(false);
</script>

<svelte:head><title>Official WCA rankings · SlowCubers</title></svelte:head>

{#snippet scopeField()}
	{#if world}<input type="hidden" name="scope" value="world" />{/if}
{/snippet}

<section class="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:gap-3">
	<div>
		<PageTitle />
		<p class="text-base-content/70">
			{world ? 'The world top 1,000' : 'Philippine rankings'} from the World Cube Association results
			export. Practice leaderboards are coming later.
		</p>
	</div>

	<div class="flex flex-wrap items-center gap-3">
		<RankTabs current={world ? 'world' : 'ph'} event={r?.query.event} type={r?.query.type} />

		{#if r}
			<div class="flex flex-wrap items-center gap-3" data-testid="official-filters">
				<form method="GET" data-sveltekit-noscroll>
					<select
						name="event"
						aria-label="Event"
						class="select"
						value={r.query.event}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						{#each r.events as ev (ev.id)}
							<option value={ev.id}>{ev.name}</option>
						{/each}
					</select>
					{@render scopeField()}
					<input type="hidden" name="type" value={r.query.type} />
					<noscript><button class="btn">Show</button></noscript>
				</form>
				<form method="GET" class="join" aria-label="Result type" data-sveltekit-noscroll>
					{@render scopeField()}
					<input type="hidden" name="event" value={r.query.event} />
					{#each ['single', 'average'] as t (t)}
						<button
							name="type"
							value={t}
							class={['btn join-item', r.query.type === t ? 'btn-primary' : 'btn-outline']}
							aria-pressed={r.query.type === t}
						>
							{t === 'single' ? 'Single' : 'Average'}
						</button>
					{/each}
				</form>
			</div>
		{/if}
	</div>

	{#if !r || r.rows.length === 0}
		<EmptyState
			icon={Icon}
			title="No official rankings yet"
			body={r?.exportDate
				? `No ${world ? 'world' : 'Philippine'} results for this event and type.`
				: 'Data comes from the World Cube Association results export after the first import.'}
		/>
	{:else}
		<div
			class="grid grid-cols-1 items-start gap-4 lg:min-h-80 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-1"
		>
			<div class="flex min-w-0 flex-col gap-4 lg:max-h-full lg:gap-3">
				<!-- Another ranking starts at its top. -->
				{#key `${r.query.event} ${r.query.type} ${world} ${r.query.page}`}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrollable region must be keyboard-focusable) -->
					<div
						class="overflow-x-auto rounded-box border border-base-300 lg:min-h-0 lg:overflow-y-auto"
						tabindex="0"
						role="region"
						aria-label="Official ranking table"
					>
						<table class="table table-sm table-pin-rows" data-testid="official-table">
							<thead>
								<tr>
									<th class="w-0 text-right">#</th>
									<th>Name</th>
									{#if world}<th class="max-sm:hidden">Country</th>{/if}
									<th class="text-right">{r.query.type === 'single' ? 'Single' : 'Average'}</th>
								</tr>
							</thead>
							<tbody>
								{#each r.rows as row (row.wcaId)}
									<tr class={[row.wcaId === me?.wcaId && 'bg-base-200']}>
										<td class="text-right">{row.rank}</td>
										<td>
											<a
												class="link"
												href={row.personUrl}
												target="_blank"
												rel="noopener noreferrer"
											>
												{row.name}<ExternalLinkIcon class="ml-1 inline size-3" aria-hidden="true" />
											</a>
											{#if row.wcaId === me?.wcaId}<span class="ml-1 badge badge-sm badge-primary">
													You
												</span>{/if}
											{#if row.handle}
												<a
													class="link ml-2 text-sm text-base-content/70"
													href={resolve('/u/[handle]', { handle: row.handle })}
												>
													@{row.handle}
												</a>
											{/if}
											{#if world}
												<div class="text-sm text-base-content/70 sm:hidden">{row.country}</div>
											{/if}
										</td>
										{#if world}<td class="max-sm:hidden">{row.country}</td>{/if}
										<td class="text-right font-mono">{row.result}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/key}

				{#if r.pages > 1}
					<form method="GET" class="join self-center" aria-label="Pages">
						{@render scopeField()}
						<input type="hidden" name="event" value={r.query.event} />
						<input type="hidden" name="type" value={r.query.type} />
						{#if r.query.page > 1}
							<button class="btn join-item" name="page" value={r.query.page - 1}>Previous</button>
						{/if}
						<span class="btn join-item btn-disabled" aria-current="page">
							Page {r.query.page} of {r.pages}
						</span>
						{#if r.query.page < r.pages}
							<button class="btn join-item" name="page" value={r.query.page + 1}>Next</button>
						{/if}
					</form>
				{/if}
			</div>

			<!-- Phones: my rank above the table, the records below it. -->
			<aside
				class="flex flex-col gap-4 max-lg:contents lg:max-h-full lg:overflow-y-auto"
				aria-label="More about this ranking"
			>
				{#if me || data.features.wca}
					<section
						class={['rounded-box border border-base-300 p-4', me && 'max-lg:order-first']}
						aria-labelledby="my-rank"
						data-testid="my-rank"
					>
						<h2 id="my-rank" class="font-semibold">Your rank</h2>
						{#if !me}
							<p class="mt-1 text-sm text-base-content/70">
								Link your WCA ID to see where you stand in every event.
							</p>
							<a class="btn mt-3 btn-sm" href={resolve('/me/wca')}>Link my WCA ID</a>
						{:else if me.result === null}
							<p class="mt-1 text-sm text-base-content/70">
								You have no official {eventName}
								{type} yet.
							</p>
						{:else}
							<dl class="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
								<dt class="text-base-content/70">Best {type}</dt>
								<dd class="text-right font-mono font-semibold">{me.result}</dd>
								{#if me.phRank}
									<dt class="text-base-content/70">Philippines</dt>
									<dd class="text-right font-semibold">#{me.phRank.toLocaleString('en')}</dd>
								{/if}
								{#if me.worldRank}
									<dt class="text-base-content/70">World</dt>
									<dd class="text-right font-semibold">#{me.worldRank.toLocaleString('en')}</dd>
								{/if}
							</dl>
							{#if myPage && me.page !== r.query.page}
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve()d above -->
								<a class="btn mt-3 btn-sm" href={myPage}>Show me in the list</a>
							{/if}
						{/if}
					</section>
				{/if}
				{#if data.records.length}
					<section
						class="rounded-box border border-base-300 px-4 pt-4 pb-2"
						aria-labelledby="event-records"
						data-testid="event-records"
					>
						<h2 id="event-records" class="font-semibold">{eventName} {type} records</h2>
						<RecordList
							eventId={r.query.event}
							{eventName}
							{type}
							records={data.records}
							onplay={(choice) => {
								video = choice;
								open = true;
							}}
						/>
					</section>
				{/if}
			</aside>
		</div>
	{/if}

	{#if data.attribution}
		<p class="text-xs text-base-content/60" data-testid="wca-attribution">{data.attribution}</p>
	{/if}
</section>

<RecordVideo bind:open title={video.title} youtubeId={video.youtubeId} />
