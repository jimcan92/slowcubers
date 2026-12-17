<script lang="ts">
	import Icon from '@lucide/svelte/icons/award';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import { resolve } from '$app/paths';
	import EmptyState from '#lib/components/EmptyState.svelte';

	let { data } = $props();
	const r = $derived(data.ranking);
</script>

<svelte:head><title>Official WCA rankings · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div>
		<h1 class="text-2xl font-bold">Official WCA rankings</h1>
		<p class="max-w-prose text-base-content/70">
			Philippine rankings from the World Cube Association results export.
		</p>
	</div>

	{#if r}
		<div class="flex flex-wrap items-end gap-3" data-testid="official-filters">
			<form method="GET" data-sveltekit-noscroll>
				<label class="fieldset">
					<span class="fieldset-legend">Event</span>
					<select
						name="event"
						class="select"
						value={r.query.event}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						{#each r.events as ev (ev.id)}
							<option value={ev.id}>{ev.name}</option>
						{/each}
					</select>
				</label>
				<input type="hidden" name="type" value={r.query.type} />
				<noscript><button class="btn">Show</button></noscript>
			</form>
			<form method="GET" class="join" aria-label="Result type" data-sveltekit-noscroll>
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

	{#if !r || r.rows.length === 0}
		<EmptyState
			icon={Icon}
			title="No official rankings yet"
			body={r?.exportDate
				? 'No Philippine results for this event and type.'
				: 'Data comes from the World Cube Association results export after the first import.'}
		/>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrollable region must be keyboard-focusable) -->
		<div
			class="overflow-x-auto rounded-box border border-base-300"
			tabindex="0"
			role="region"
			aria-label="Official ranking table"
		>
			<table class="table" data-testid="official-table">
				<thead>
					<tr>
						<th class="text-right">#</th>
						<th>Name</th>
						<th class="text-right">{r.query.type === 'single' ? 'Single' : 'Average'}</th>
					</tr>
				</thead>
				<tbody>
					{#each r.rows as row (row.wcaId)}
						<tr>
							<td class="text-right">{row.rank}</td>
							<td>
								<a class="link" href={row.personUrl} target="_blank" rel="noopener noreferrer">
									{row.name}<ExternalLinkIcon class="ml-1 inline size-3" aria-hidden="true" />
								</a>
								{#if row.handle}
									<a
										class="link ml-2 text-sm text-base-content/70"
										href={resolve('/u/[handle]', { handle: row.handle })}
									>
										@{row.handle}
									</a>
								{/if}
							</td>
							<td class="text-right font-mono">{row.result}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if r.pages > 1}
			<form method="GET" class="join self-center" aria-label="Pages">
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
	{/if}

	{#if data.attribution}
		<p class="text-xs text-base-content/60" data-testid="wca-attribution">{data.attribution}</p>
	{/if}
</section>
