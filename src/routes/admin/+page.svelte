<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import DailyChart from '#lib/components/DailyChart.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { copyText } from '#lib/states/solve-actions.ts';

	let { data } = $props();
	const usage = $derived(data.usage);

	const PERIODS = [
		{ id: 'today', title: 'Today', short: 'Today', than: 'yesterday' },
		{ id: 'week', title: 'Last 7 days', short: '7 days', than: 'the 7 days before' },
		{ id: 'month', title: 'Last 30 days', short: '30 days', than: 'the 30 days before' }
	] as const;
	const DEVICES = [
		{ key: 'open', label: 'Devices' },
		{ key: 'new', label: 'New devices' },
		{ key: 'solve', label: 'Finished a solve' },
		{ key: 'installed', label: 'Installed app' }
	] as const;
	const members = $derived([
		{ label: 'New accounts', counts: usage.accounts.created },
		{ label: 'Members who synced solves', counts: usage.synced.members },
		{ label: 'Solves synced', counts: usage.synced.solves }
	]);

	const full = new Intl.NumberFormat('en');
	const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
	/** In full up to 9,999, then 12.3K. */
	const short = (n: number) => (Math.abs(n) < 10_000 ? full : compact).format(n);

	type Pair = { now: number; before: number };
	function change({ now, before }: Pair) {
		if (now === before) return `Same as\u00a0${short(before)}`;
		return `${now > before ? '+' : '−'}${short(Math.abs(now - before))} from\u00a0${short(before)}`;
	}

	const linkOf = (id: string) => `${page.url.origin}${resolve('/')}?from=${id}`;
</script>

<svelte:head><title>App usage · SlowCubers</title></svelte:head>

{#snippet cells(counts: Record<'today' | 'week' | 'month', Pair>, compare = false)}
	{#each PERIODS as p (p.id)}
		<td class="text-right">
			<span class="font-mono tabular-nums">{short(counts[p.id].now)}</span>
			{#if compare}
				<span class="block text-xs text-base-content/70 sm:whitespace-nowrap">
					{change(counts[p.id])}
				</span>
			{/if}
		</td>
	{/each}
{/snippet}

{#snippet periodHeads()}
	{#each PERIODS as p (p.id)}<th scope="col" class="text-right whitespace-normal">
			{p.short}
		</th>{/each}
{/snippet}

<div class="flex flex-col gap-6">
	<div>
		<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/me/settings')}>Settings</a></li>
				<li><span aria-current="page">App usage</span></li>
			</ul>
		</nav>
		<PageTitle />
		<p class="max-w-prose text-base-content/70">
			Each device is counted once a day, with or without an account. The figures for 7 and 30 days
			add up the devices of each day, so they are not unique people: someone who comes back on 5
			days counts as 5. Today is not over yet.
		</p>
	</div>

	{#each PERIODS as p (p.id)}
		<section aria-labelledby="{p.id}-title" class="flex flex-col gap-2" data-testid={p.id}>
			<div>
				<h2 id="{p.id}-title" class="text-lg font-semibold">{p.title}</h2>
				<p class="text-sm text-base-content/70">Compared with {p.than}</p>
			</div>
			<div class="grid grid-cols-1 gap-2 min-[22rem]:grid-cols-2 lg:grid-cols-4">
				{#each DEVICES as d (d.key)}
					{@const pair = usage.devices[d.key][p.id]}
					<div class="stats border border-base-300" data-stat={d.key}>
						<div class="stat">
							<div class="stat-title">{d.label}</div>
							<div class="stat-value">{short(pair.now)}</div>
							<div class="stat-desc">{change(pair)}</div>
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/each}

	<section aria-labelledby="daily-title" class="flex flex-col gap-2">
		<h2 id="daily-title" class="text-lg font-semibold">Devices each day</h2>
		<DailyChart days={usage.days} />
	</section>

	<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
		<section aria-labelledby="members-title" class="flex min-w-0 flex-col gap-2">
			<h2 id="members-title" class="text-lg font-semibold">Accounts</h2>
			<p class="text-sm text-base-content/70">
				<strong class="text-base-content" data-testid="accounts-total">
					{full.format(usage.accounts.total)}
				</strong>
				{usage.accounts.total === 1 ? 'account' : 'accounts'} in total. A member counts once in each period.
			</p>
			<table class="table table-sm" data-testid="members-table">
				<thead>
					<tr><th scope="col"><span class="sr-only">What</span></th>{@render periodHeads()}</tr>
				</thead>
				<tbody>
					{#each members as m (m.label)}
						<tr>
							<th scope="row" class="font-normal">{m.label}</th>
							{@render cells(m.counts, true)}
						</tr>
					{/each}
				</tbody>
			</table>
		</section>

		<section aria-labelledby="sources-title" class="flex min-w-0 flex-col gap-2">
			<h2 id="sources-title" class="text-lg font-semibold">Links</h2>
			<p class="text-sm text-base-content/70">
				Share a different link in each place to see how many devices came from it.
			</p>
			<table class="table table-sm" data-testid="sources-table">
				<thead>
					<tr>
						<th scope="col">Place</th>
						{@render periodHeads()}
					</tr>
				</thead>
				<tbody>
					{#each usage.sources as s (s.id)}
						<tr>
							<th scope="row" class="font-normal">
								{s.label}
								<span class="block text-xs break-all text-base-content/70 max-sm:hidden">
									{linkOf(s.id)}
								</span>
								<button
									type="button"
									class="btn btn-xs"
									aria-label="Copy link for {s.label}"
									onclick={() => copyText(linkOf(s.id))}
								>
									Copy link
								</button>
							</th>
							{@render cells(s.counts)}
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	</div>

	<section aria-labelledby="about-title" class="flex flex-col gap-2">
		<h2 id="about-title" class="text-lg font-semibold">About these numbers</h2>
		<ul class="max-w-prose list-disc pl-6 text-sm text-base-content/70">
			<li>
				Browsers that ask not to be tracked are not counted. Brave asks this by default, so the real
				numbers are higher.
			</li>
			<li>
				Anyone could send false counts to make these numbers bigger. Use them as a guide, not as
				proof.
			</li>
			<li>
				The same person counts again in another browser, in a private window, after clearing the
				browser, and on an iPhone in the installed app.
			</li>
			<li>Days start at midnight in Manila.</li>
		</ul>
	</section>
</div>
