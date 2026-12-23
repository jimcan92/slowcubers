<script lang="ts">
	import UsersIcon from '@lucide/svelte/icons/users';
	import { resolve } from '$app/paths';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import RankTabs from '#lib/components/RankTabs.svelte';
	import { formatFor } from '#lib/timer/stats.ts';

	let { data } = $props();
	const b = $derived(data.board);
	const TYPES = [
		{ id: 'single', label: 'Single' },
		{ id: 'ao5', label: 'Ao5' },
		{ id: 'ao12', label: 'Ao12' }
	] as const;
	const typeLabel = $derived(TYPES.find((t) => t.id === b?.query.type)?.label);
</script>

<svelte:head><title>Friends ranking · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div>
		<PageTitle />
		<p class="max-w-prose text-base-content/70">
			You and the friends who share their best times. Practice times, not verified.
			{#if b}<a class="link" href={resolve('/friends')}>Manage friends</a>{/if}
		</p>
	</div>

	<RankTabs
		current="friends"
		event={b?.query.event}
		type={b?.query.type === 'single' ? 'single' : 'average'}
	/>

	{#if !b}
		<EmptyState
			icon={UsersIcon}
			title="Compare times with friends"
			body="Log in to add friends and see who is faster. You choose what they can see."
		>
			{#snippet action()}
				<a class="btn btn-primary" href="{resolve('/login')}?next=%2Fleaderboards%2Ffriends">
					Log in
				</a>
			{/snippet}
		</EmptyState>
	{:else if b.friends === 0}
		<EmptyState
			icon={UsersIcon}
			title="No friends yet"
			body="Add a friend by handle, link or QR code. Friends who share their best times show here."
		>
			{#snippet action()}
				<a class="btn btn-primary" href={resolve('/friends')}>Add a friend</a>
			{/snippet}
		</EmptyState>
	{:else}
		<div class="flex flex-wrap items-end gap-3">
			<form method="GET" data-sveltekit-noscroll>
				<label class="fieldset">
					<span class="fieldset-legend">Event</span>
					<select
						name="event"
						class="select"
						value={b.query.event}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						{#each b.events as ev (ev.id)}
							<option value={ev.id}>{ev.name}</option>
						{/each}
					</select>
				</label>
				<input type="hidden" name="type" value={b.query.type} />
				<noscript><button class="btn">Show</button></noscript>
			</form>
			<form method="GET" aria-label="Result type" data-sveltekit-noscroll>
				<input type="hidden" name="event" value={b.query.event} />
				<div class="join">
					{#each TYPES as t (t.id)}
						<button
							name="type"
							value={t.id}
							class={['btn join-item', b.query.type === t.id ? 'btn-primary' : 'btn-outline']}
							aria-pressed={b.query.type === t.id}
						>
							{t.label}
						</button>
					{/each}
				</div>
			</form>
		</div>

		{#if b.rows.length === 0}
			<EmptyState
				icon={UsersIcon}
				title="No times yet"
				body="Nobody here has a time for this event and type, or your friends do not share theirs."
			/>
		{:else}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrollable region must be keyboard-focusable) -->
			<div
				class="overflow-x-auto rounded-box border border-base-300"
				tabindex="0"
				role="region"
				aria-label="Friends ranking table"
			>
				<table class="table" data-testid="friends-table">
					<thead>
						<tr>
							<th class="text-right">#</th>
							<th>Name</th>
							<th class="text-right">{typeLabel}</th>
						</tr>
					</thead>
					<tbody>
						{#each b.rows as row (row.handle)}
							<tr class={{ 'bg-base-200': row.me }}>
								<td class="text-right">{row.rank}</td>
								<td>
									{#if row.me}
										{row.displayName} <span class="badge badge-sm">You</span>
									{:else}
										<a class="link" href={resolve('/friends/[handle]', { handle: row.handle })}>
											{row.displayName}
										</a>
									{/if}
								</td>
								<td class="text-right font-mono">{formatFor(b.query.event, row.value)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/if}
</section>
