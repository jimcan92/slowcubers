<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatFor, formatSolve } from '#lib/timer/stats.ts';

	let { data } = $props();
	const friend = $derived(data.friend);
	const KINDS = { single: 'single', ao5: 'Ao5', ao12: 'Ao12' } as const;

	/** `2026-12-23` as the reader writes dates; noon, so no time zone moves it to another day. */
	const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString();
</script>

<svelte:head><title>{friend.displayName} · Friends · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-6">
	<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
		<ul>
			<li><a href={resolve('/friends')}>Friends</a></li>
			<li><span aria-current="page">@{friend.handle}</span></li>
		</ul>
	</nav>
	<header class="flex items-center gap-4">
		<div class="avatar avatar-placeholder">
			<div class="w-16 rounded-full bg-primary text-primary-content">
				<span class="text-xl" aria-hidden="true">{friend.initials}</span>
			</div>
		</div>
		<div class="min-w-0">
			<h1 class="text-2xl font-bold break-words">{friend.displayName}</h1>
			<p class="text-base-content/70 max-lg:hidden">@{friend.handle}</p>
		</div>
	</header>

	{#if !friend.bests && !friend.activity && !friend.solves}
		<p class="text-base-content/70" data-testid="nothing-shared">
			@{friend.handle} is not sharing anything now.
		</p>
	{/if}

	{#if friend.activity}
		{@const a = friend.activity}
		<div data-testid="friend-activity">
			<h2 class="mb-2 text-lg font-semibold">Activity</h2>
			<p>
				<b>{a.solvesThisWeek}</b>
				{a.solvesThisWeek === 1 ? 'solve' : 'solves'} in the 7 days up to yesterday.
			</p>
			{#if a.newBests.length > 0}
				<p class="mt-2">New bests in the 30 days up to yesterday:</p>
				<ul class="list-disc pl-6">
					{#each a.newBests as n (n.eventId)}
						<li>{n.eventName}: {n.kinds.map((k) => KINDS[k]).join(', ')}</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-2">No new bests in the 30 days up to yesterday.</p>
			{/if}
		</div>
	{/if}

	{#if friend.bests}
		<div data-testid="friend-bests">
			<h2 class="mb-2 text-lg font-semibold">Best times</h2>
			{#if friend.bests.length === 0}
				<p class="text-base-content/70">No times yet.</p>
			{:else}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (scrollable region must be keyboard-focusable) -->
				<div
					class="overflow-x-auto rounded-box border border-base-300"
					tabindex="0"
					role="region"
					aria-label="Best times table"
				>
					<table class="table">
						<thead>
							<tr>
								<th>Event</th>
								<th class="text-right">Single</th>
								<th class="text-right">Ao5</th>
								<th class="text-right">Ao12</th>
							</tr>
						</thead>
						<tbody>
							{#each friend.bests as row (row.eventId)}
								<tr>
									<td>{row.eventName}</td>
									{#each [row.single, row.ao5, row.ao12] as value, i (i)}
										<td class="text-right font-mono">
											{formatFor(row.eventId, value ?? undefined)}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="mt-2 text-sm text-base-content/70">Practice times, not verified.</p>
			{/if}
		</div>
	{/if}

	{#if friend.solves}
		{@const solves = friend.solves}
		<div data-testid="friend-solves">
			<h2 class="text-lg font-semibold">Latest solves</h2>
			<p class="mb-2 text-sm text-base-content/70">Up to yesterday.</p>
			{#if solves.rows.length === 0}
				<p class="text-base-content/70">No solves to show yet.</p>
			{:else}
				<form method="GET" data-sveltekit-noscroll class="mb-3">
					<label class="fieldset">
						<span class="fieldset-legend">Event</span>
						<select
							name="event"
							class="select"
							value={solves.event}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
						>
							{#each solves.events as ev (ev.id)}
								<option value={ev.id}>{ev.name}</option>
							{/each}
						</select>
					</label>
					<noscript><button class="btn">Show</button></noscript>
				</form>
				<ul class="divide-y divide-base-300 rounded-box border border-base-300">
					{#each solves.rows as row, i (i)}
						<li class="px-4 py-3">
							<div class="flex items-baseline justify-between gap-3">
								<span class="font-mono font-semibold">{formatSolve(solves.event, row)}</span>
								<span class="text-sm text-base-content/70">{day(row.date)}</span>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</section>
