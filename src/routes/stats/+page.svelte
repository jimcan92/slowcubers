<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ChartLineIcon from '@lucide/svelte/icons/chart-line';
	import MessageSquareIcon from '@lucide/svelte/icons/message-square';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EditSolveDialog from '#lib/components/timer/EditSolveDialog.svelte';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import PbChart from '#lib/components/timer/PbChart.svelte';
	import SessionPicker, { ALL } from '#lib/components/timer/SessionPicker.svelte';
	import SolveDialog from '#lib/components/timer/SolveDialog.svelte';
	import TrendChart from '#lib/components/timer/TrendChart.svelte';
	import { deleteSolve } from '#lib/states/solve-actions.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import { eventLabel, type EventId } from '#lib/timer/events.ts';
	import type { Penalty } from '#lib/timer/machine.ts';
	import { formatFor, formatSolve, resultOf, type Result, type Stat } from '#lib/timer/stats.ts';

	const PAGE = 50;

	let wanted = $state(0);
	/** Only a view: the timer stays in its session. */
	let all = $state(false);
	let editing = $state<StoredSolve>();
	let deleting = $state<StoredSolve>();
	let confirmOpen = $state(false);

	const fm = $derived(timer.eventId === '333fm');
	const fmt = (r: Result | undefined) => formatFor(timer.eventId, r);
	const solves = $derived(all ? timer.allSolves : timer.solves);
	const stats = $derived(all ? timer.allStats : timer.stats);
	const results = $derived(solves.map(resultOf));
	const newest = $derived(solves.slice().reverse());
	const pages = $derived(Math.max(1, Math.ceil(newest.length / PAGE)));
	/** Deleting the last solve of the last page steps back to the one before. */
	const pageNo = $derived(Math.min(wanted, pages - 1));
	const shown = $derived(newest.slice(pageNo * PAGE, pageNo * PAGE + PAGE));

	const cards = $derived.by(() => {
		const s = stats;
		const pair = (label: string, stat: Stat) => ({
			label,
			current: fmt(stat.current),
			best: fmt(stat.best)
		});
		return [
			pair('Single', s.single),
			pair('Mo3', s.mo3),
			pair('Ao5', s.ao5),
			pair('Ao12', s.ao12),
			pair('Ao50', s.ao50),
			pair('Ao100', s.ao100)
		];
	});

	async function changeEvent(id: EventId) {
		wanted = 0;
		await timer.selectEvent(id);
	}

	async function changeSession(id: string) {
		wanted = 0;
		all = id === ALL;
		if (!all) await timer.selectSession(id);
	}

	async function createSession(name: string) {
		wanted = 0;
		all = false;
		await timer.newSession(name);
	}

	async function save(clientId: string, changes: { timeMs?: number; penalty: Penalty }) {
		if (changes.timeMs !== undefined) await timer.editTime(clientId, changes.timeMs);
		await timer.setPenalty(clientId, changes.penalty);
		toasts.show('Solve updated', { kind: 'success' });
	}

	const when = (t: number) =>
		new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	onMount(() => {
		timer.init().catch(() => toasts.show('Could not open saved solves.', { kind: 'error' }));
		return () => (ui.solve = undefined);
	});
</script>

<svelte:head><title>Stats · SlowCubers</title></svelte:head>

{#snippet card(label: string, value: string, note: string, best = '')}
	<div
		class="min-w-0 rounded-box border border-base-300 px-0.5 py-2 text-center wrap-anywhere"
		data-stat={label === 'Solves' ? 'Count' : label}
	>
		<h3 class="text-xs text-base-content/70">{label}</h3>
		<p class="font-mono text-sm font-semibold tabular-nums sm:text-base xl:text-xl">{value}</p>
		<p class="flex flex-wrap justify-center gap-x-1 text-xs text-base-content/70">
			{note}
			{#if best}<span class="font-mono tabular-nums">{best}</span>{/if}
		</p>
	</div>
{/snippet}

<div class="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:gap-3">
	<div class="flex flex-wrap items-center gap-2">
		<PageTitle class="mr-auto" />
		<EventPicker value={timer.eventId} onchange={changeEvent} />
		{#if timer.loaded}
			<div class="min-w-55 max-sm:flex-1 sm:w-80">
				<SessionPicker
					sessions={timer.sessions}
					all
					value={all ? ALL : timer.sessionId}
					onselect={changeSession}
					oncreate={createSession}
				/>
			</div>
		{/if}
	</div>

	{#if !timer.loaded || (all && timer.others === undefined)}
		<Skeleton rows={4} label="Loading stats" />
	{:else if all && timer.others === null}
		<p role="alert">
			Could not open the solves of your other sessions. Reload the page to try again.
		</p>
	{:else if solves.length === 0}
		<div
			class="flex flex-col items-center gap-3 rounded-box border border-dashed border-base-300 p-8 text-center"
		>
			<div class="grid size-10 place-items-center rounded-field bg-base-200">
				<ChartLineIcon class="size-5" />
			</div>
			<h2 class="font-semibold">
				No {eventLabel(timer.eventId)} solves {all ? '' : 'in this session '}yet
			</h2>
			<p class="text-sm text-base-content/70">Do a few solves and your averages show up here.</p>
			<a class="btn btn-primary" href={resolve('/')}>Go to the timer</a>
		</div>
	{:else}
		<section aria-labelledby="averages-title">
			<h2 id="averages-title" class="sr-only">Averages</h2>
			<div class="grid grid-cols-4 gap-1.5 lg:grid-cols-8 lg:gap-2" data-testid="stat-cards">
				{#each cards as c (c.label)}
					{@render card(c.label, c.current, 'Best', c.best)}
				{/each}
				{@render card('Mean', fmt(stats.mean), 'Without DNFs')}
				{@render card('Solves', String(stats.count), `${stats.dnfs} DNF`)}
			</div>
		</section>

		<div
			class="grid grid-cols-1 items-start gap-4 lg:min-h-80 lg:flex-1 lg:grid-cols-2 lg:grid-rows-1"
		>
			<!-- Phones read the charts first; desktop has the solves at the left. -->
			<div class="flex min-w-0 flex-col gap-4 lg:order-last lg:max-h-full lg:overflow-y-auto">
				{#if solves.length > 1}
					<section
						aria-labelledby="trend-title"
						class="flex flex-col gap-2 rounded-box border border-base-300 p-3"
					>
						<h2 id="trend-title" class="text-lg font-semibold">Trend</h2>
						<div class="h-48">
							<TrendChart {results} series={stats.series} format={fmt} />
						</div>
					</section>
				{/if}

				<section
					aria-labelledby="pb-title"
					class="flex flex-col gap-2 rounded-box border border-base-300 p-3"
				>
					<h2 id="pb-title" class="text-lg font-semibold">PB history</h2>
					{#if stats.pbs.length}
						<PbChart points={stats.pbs} format={(v) => fmt(v)} />
					{:else}
						<p class="text-sm text-base-content/70">No records yet: every solve so far is a DNF.</p>
					{/if}
				</section>
			</div>

			<section
				aria-labelledby="solves-title"
				class="@container flex min-w-0 flex-col gap-2 rounded-box border border-base-300 py-3 max-lg:max-h-[75dvh] lg:max-h-full"
			>
				<h2 id="solves-title" class="px-3 text-lg font-semibold">Solves</h2>
				<!-- A new list starts at its top. -->
				{#key `${timer.eventId} ${all || timer.sessionId} ${pageNo}`}
					<div class="min-h-0 overflow-auto">
						<table class="table table-sm table-pin-rows" data-testid="solve-list">
							<thead>
								<tr>
									<th scope="col">#</th>
									<th scope="col">Result</th>
									<th scope="col" class="hidden @lg:table-cell">Scramble</th>
									<th scope="col" class="hidden @2xl:table-cell">When</th>
									<th scope="col"><span class="sr-only">Actions</span></th>
								</tr>
							</thead>
							<tbody>
								{#each shown as s, i (s.clientId)}
									{@const n = newest.length - pageNo * PAGE - i}
									<tr>
										<td class="text-base-content/70">{n}</td>
										<td>
											<button
												type="button"
												class="-mx-2 cursor-pointer whitespace-nowrap rounded-field px-2 py-1 font-mono font-semibold tabular-nums hover:bg-base-300"
												aria-label="Solve {n}: {formatSolve(timer.eventId, s)}"
												aria-haspopup="dialog"
												onclick={() => (ui.solve = s.clientId)}
											>
												{formatSolve(timer.eventId, s)}
											</button>
											{#if s.source === 'manual'}<span class="badge badge-ghost badge-sm">
													manual
												</span>{/if}
											{#if s.comment}<MessageSquareIcon
													class="inline size-3.5 text-base-content/70"
													aria-hidden="true"
												/><span class="sr-only">Has a comment</span>{/if}
										</td>
										<!-- Takes the width that is left, and no more. -->
										<td
											class="hidden w-full max-w-0 truncate font-mono text-xs @lg:table-cell"
											title={s.scramble}
										>
											{s.scramble}
										</td>
										<td class="hidden whitespace-nowrap @2xl:table-cell">{when(s.createdAt)}</td>
										<td>
											<div class="flex justify-end gap-1">
												<button
													type="button"
													class="btn btn-ghost btn-xs"
													onclick={() => (editing = s)}
												>
													Edit<span class="sr-only"> solve {n}</span>
												</button>
												<button
													type="button"
													class="btn btn-ghost btn-xs"
													onclick={() => {
														deleting = s;
														confirmOpen = true;
													}}
												>
													Delete<span class="sr-only"> solve {n}</span>
												</button>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/key}
				{#if pages > 1}
					<nav class="join self-center" aria-label="Solve pages">
						<button
							class="btn join-item"
							disabled={pageNo === 0}
							onclick={() => (wanted = pageNo - 1)}
						>
							Newer
						</button>
						<span class="btn join-item pointer-events-none" aria-live="polite">
							Page {pageNo + 1} of {pages}
						</span>
						<button
							class="btn join-item"
							disabled={pageNo >= pages - 1}
							onclick={() => (wanted = pageNo + 1)}
						>
							Older
						</button>
					</nav>
				{/if}
			</section>
		</div>
	{/if}
</div>

<SolveDialog bind:id={ui.solve} {solves} />
<EditSolveDialog bind:solve={editing} {fm} onsave={save} />
<ConfirmDialog
	bind:open={confirmOpen}
	title="Delete this solve?"
	message={deleting
		? `${formatSolve(timer.eventId, deleting)} will be removed from ${all ? 'its' : 'this'} session.`
		: ''}
	confirmLabel="Delete solve"
	onconfirm={() => deleting && deleteSolve(deleting.clientId)}
/>
