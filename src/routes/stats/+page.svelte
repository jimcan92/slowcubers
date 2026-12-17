<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ChartLineIcon from '@lucide/svelte/icons/chart-line';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EditSolveDialog from '#lib/components/timer/EditSolveDialog.svelte';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import PbChart from '#lib/components/timer/PbChart.svelte';
	import SessionPicker from '#lib/components/timer/SessionPicker.svelte';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import { eventLabel, type EventId } from '#lib/timer/events.ts';
	import type { Penalty } from '#lib/timer/machine.ts';
	import { formatFor, formatSolve, pbHistory, type Result, type Stat } from '#lib/timer/stats.ts';

	const PAGE = 50;

	let pageNo = $state(0);
	let editing = $state<StoredSolve>();
	let deleting = $state<StoredSolve>();
	let confirmOpen = $state(false);

	const fm = $derived(timer.eventId === '333fm');
	const fmt = (r: Result | undefined) => formatFor(timer.eventId, r);
	const newest = $derived(timer.solves.slice().reverse());
	const pages = $derived(Math.max(1, Math.ceil(newest.length / PAGE)));
	const shown = $derived(newest.slice(pageNo * PAGE, pageNo * PAGE + PAGE));
	const history = $derived(pbHistory(timer.results));

	const cards = $derived.by(() => {
		const s = timer.stats;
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
		pageNo = 0;
		await timer.selectEvent(id);
	}

	async function changeSession(id: string) {
		pageNo = 0;
		await timer.selectSession(id);
	}

	async function save(clientId: string, changes: { timeMs?: number; penalty: Penalty }) {
		if (changes.timeMs !== undefined) await timer.editTime(clientId, changes.timeMs);
		await timer.setPenalty(clientId, changes.penalty);
		toasts.show('Solve updated', { kind: 'success' });
	}

	async function remove() {
		const s = deleting;
		if (!s) return;
		await timer.remove(s.clientId);
		if (pageNo >= Math.ceil((newest.length - 1) / PAGE)) pageNo = Math.max(0, pageNo - 1);
		toasts.show('Solve deleted', {
			action: { label: 'Undo', run: () => timer.restore(s.clientId) },
			ms: 6000
		});
	}

	const when = (t: number) =>
		new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	onMount(() => {
		timer.init().catch(() => toasts.show('Could not open saved solves.', { kind: 'error' }));
	});
</script>

<svelte:head><title>Stats · SlowCubers</title></svelte:head>

<div class="flex flex-col gap-6">
	<div class="flex flex-col gap-3">
		<h1 class="text-2xl font-bold">Stats</h1>
		<div class="flex flex-wrap items-center gap-2">
			<EventPicker value={timer.eventId} onchange={changeEvent} />
			{#if timer.loaded}
				<SessionPicker
					sessions={timer.sessions}
					value={timer.sessionId}
					onselect={changeSession}
					oncreate={(name) => timer.newSession(name)}
					onrename={(id, name) => timer.renameSession(id, name)}
				/>
			{/if}
		</div>
	</div>

	{#if !timer.loaded}
		<Skeleton rows={4} label="Loading stats" />
	{:else if timer.solves.length === 0}
		<div
			class="flex flex-col items-center gap-3 rounded-box border border-dashed border-base-300 p-8 text-center"
		>
			<div class="grid size-10 place-items-center rounded-field bg-base-200">
				<ChartLineIcon class="size-5" />
			</div>
			<h2 class="font-semibold">No {eventLabel(timer.eventId)} solves in this session yet</h2>
			<p class="text-sm text-base-content/70">Do a few solves and your averages show up here.</p>
			<a class="btn btn-primary" href={resolve('/')}>Go to the timer</a>
		</div>
	{:else}
		<section aria-labelledby="averages-title" class="flex flex-col gap-3">
			<h2 id="averages-title" class="text-lg font-semibold">Averages</h2>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="stat-cards">
				{#each cards as c (c.label)}
					<div class="rounded-box border border-base-300 bg-base-100 p-3" data-stat={c.label}>
						<h3 class="text-sm text-base-content/70">{c.label}</h3>
						<p class="font-mono text-2xl tabular-nums">{c.current}</p>
						<p class="text-xs text-base-content/70">Best <span class="font-mono">{c.best}</span></p>
					</div>
				{/each}
				<div class="rounded-box border border-base-300 bg-base-100 p-3" data-stat="Mean">
					<h3 class="text-sm text-base-content/70">Mean</h3>
					<p class="font-mono text-2xl tabular-nums">{fmt(timer.stats.mean)}</p>
					<p class="text-xs text-base-content/70">Without DNFs</p>
				</div>
				<div class="rounded-box border border-base-300 bg-base-100 p-3" data-stat="Count">
					<h3 class="text-sm text-base-content/70">Solves</h3>
					<p class="font-mono text-2xl tabular-nums">{timer.stats.count}</p>
					<p class="text-xs text-base-content/70">{timer.stats.dnfs} DNF</p>
				</div>
			</div>
		</section>

		<section aria-labelledby="pb-title" class="flex flex-col gap-3">
			<h2 id="pb-title" class="text-lg font-semibold">PB history</h2>
			{#if history.length}
				<PbChart points={history} format={(v) => fmt(v)} />
			{:else}
				<p class="text-sm text-base-content/70">No records yet: every solve so far is a DNF.</p>
			{/if}
		</section>

		<section aria-labelledby="solves-title" class="flex flex-col gap-3">
			<h2 id="solves-title" class="text-lg font-semibold">Solves</h2>
			<div class="overflow-x-auto rounded-box border border-base-300">
				<table class="table" data-testid="solve-list">
					<thead>
						<tr>
							<th scope="col">#</th>
							<th scope="col">Result</th>
							<th scope="col" class="hidden sm:table-cell">Scramble</th>
							<th scope="col" class="hidden md:table-cell">When</th>
							<th scope="col"><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each shown as s, i (s.clientId)}
							<tr>
								<td class="text-base-content/70">{newest.length - pageNo * PAGE - i}</td>
								<td class="font-mono tabular-nums">
									{formatSolve(timer.eventId, s)}
									{#if s.source === 'manual'}<span class="badge badge-ghost badge-sm">
											manual
										</span>{/if}
								</td>
								<td
									class="hidden max-w-xs truncate font-mono text-xs sm:table-cell"
									title={s.scramble}
								>
									{s.scramble}
								</td>
								<td class="hidden text-sm md:table-cell">{when(s.createdAt)}</td>
								<td>
									<div class="flex justify-end gap-1">
										<button
											type="button"
											class="btn btn-ghost btn-sm"
											onclick={() => (editing = s)}
										>
											Edit<span class="sr-only"> solve {newest.length - pageNo * PAGE - i}</span>
										</button>
										<button
											type="button"
											class="btn btn-ghost btn-sm"
											onclick={() => {
												deleting = s;
												confirmOpen = true;
											}}
										>
											Delete<span class="sr-only"> solve {newest.length - pageNo * PAGE - i}</span>
										</button>
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if pages > 1}
				<nav class="join self-center" aria-label="Solve pages">
					<button class="btn join-item" disabled={pageNo === 0} onclick={() => pageNo--}>
						Newer
					</button>
					<span class="btn join-item pointer-events-none" aria-live="polite">
						Page {pageNo + 1} of {pages}
					</span>
					<button class="btn join-item" disabled={pageNo >= pages - 1} onclick={() => pageNo++}>
						Older
					</button>
				</nav>
			{/if}
		</section>
	{/if}
</div>

<EditSolveDialog bind:solve={editing} {fm} onsave={save} />
<ConfirmDialog
	bind:open={confirmOpen}
	title="Delete this solve?"
	message={deleting
		? `${formatSolve(timer.eventId, deleting)} will be removed from this session.`
		: ''}
	confirmLabel="Delete solve"
	onconfirm={remove}
/>
