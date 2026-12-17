<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import LastSolveActions from '#lib/components/timer/LastSolveActions.svelte';
	import ManualEntry from '#lib/components/timer/ManualEntry.svelte';
	import ScrambleBox from '#lib/components/timer/ScrambleBox.svelte';
	import ScramblePreview from '#lib/components/timer/ScramblePreview.svelte';
	import SessionPicker from '#lib/components/timer/SessionPicker.svelte';
	import TimerPad from '#lib/components/timer/TimerPad.svelte';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { eventLabel, isManualEvent, usesInspection, type EventId } from '#lib/timer/events.ts';
	import { getScramble, prefetchScramble } from '#lib/timer/scrambler.ts';
	import type { Phase, SolveResult } from '#lib/timer/machine.ts';
	import { formatFor, formatSolve } from '#lib/timer/stats.ts';

	let scramble = $state('');
	let scrambling = $state(false);
	let touch = $state(false);
	let padSolveId = $state<string>();
	let scrambleRun = 0;

	const manual = $derived(isManualEvent(timer.eventId));
	const recent = $derived(timer.solves.slice(-12).reverse());
	const stoppedText = $derived(
		padSolveId && timer.last?.clientId === padSolveId
			? formatSolve(timer.eventId, timer.last)
			: undefined
	);
	const fmt = (r: Parameters<typeof formatFor>[1]) => formatFor(timer.eventId, r);

	async function nextScramble() {
		const run = ++scrambleRun;
		const eventId = timer.eventId;
		scramble = '';
		scrambling = true;
		try {
			const s = await getScramble(eventId);
			if (run === scrambleRun) scramble = s;
		} catch {
			if (run === scrambleRun)
				toasts.show('Could not generate a scramble. Try again.', { kind: 'error' });
		} finally {
			if (run === scrambleRun) scrambling = false;
		}
	}

	function onphase(p: Phase) {
		ui.focus = p === 'inspecting' || p === 'holding' || p === 'ready' || p === 'running';
		// Make the next scramble while the user solves, so it shows as soon as they stop.
		if (p === 'running') prefetchScramble(timer.eventId);
	}

	async function onsolve(result: SolveResult, source: 'timer' | 'manual' = 'timer') {
		const used = scramble;
		nextScramble();
		try {
			const solve = await timer.addSolve(result, used, source);
			padSolveId = solve.clientId;
		} catch {
			toasts.show('Could not save the solve in this browser.', { kind: 'error' });
		}
	}

	function onmanual(moves: number | null) {
		onsolve(
			moves === null
				? { timeMs: 0, penalty: 'dnf', inspectionMs: null }
				: { timeMs: moves * 100, penalty: 'none', inspectionMs: null },
			'manual'
		);
	}

	async function changeEvent(id: EventId) {
		padSolveId = undefined;
		await timer.selectEvent(id);
		nextScramble();
	}

	async function changeSession(id: string) {
		padSolveId = undefined;
		await timer.selectSession(id);
	}

	async function deleteLast() {
		const last = timer.last;
		if (!last) return;
		await timer.remove(last.clientId);
		toasts.show('Solve deleted', {
			action: { label: 'Undo', run: () => timer.restore(last.clientId) },
			ms: 6000
		});
	}

	onMount(() => {
		touch = matchMedia('(pointer: coarse)').matches;
		timer
			.init()
			.then(nextScramble, () => toasts.show('Could not open saved solves.', { kind: 'error' }));
		return () => (ui.focus = false);
	});
</script>

<svelte:head><title>Timer · SlowCubers</title></svelte:head>

<h1 class="sr-only">Timer</h1>

<div class={['grid gap-4', !ui.focus && 'lg:grid-cols-[1fr_18rem]']}>
	<section class="flex min-w-0 flex-col gap-3" aria-label="Timer">
		{#if !ui.focus}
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
			<ScrambleBox {scramble} loading={scrambling} onnext={nextScramble} />
		{/if}

		{#if !timer.loaded}
			<Skeleton rows={2} label="Loading timer" />
		{:else if manual}
			<ManualEntry disabled={!scramble} onsubmit={onmanual} />
		{:else}
			<TimerPad
				inspection={usesInspection(timer.eventId, timer.settings.inspection)}
				disabled={!scramble}
				sound={timer.settings.sound}
				{touch}
				{stoppedText}
				{onphase}
				onsolve={(r) => onsolve(r)}
			/>
		{/if}

		{#if !ui.focus && timer.loaded}
			{#if timer.last}
				<LastSolveActions
					solve={timer.last}
					onpenalty={(p) => timer.setPenalty(timer.last!.clientId, p)}
					ondelete={deleteLast}
				/>
			{/if}

			<dl class="grid grid-cols-3 gap-2 text-center" data-testid="quick-stats">
				<div class="rounded-box bg-base-200 p-2">
					<dt class="text-xs text-base-content/70">Ao5</dt>
					<dd class="font-mono text-lg tabular-nums">{fmt(timer.stats.ao5.current)}</dd>
				</div>
				<div class="rounded-box bg-base-200 p-2">
					<dt class="text-xs text-base-content/70">Ao12</dt>
					<dd class="font-mono text-lg tabular-nums">{fmt(timer.stats.ao12.current)}</dd>
				</div>
				<div class="rounded-box bg-base-200 p-2">
					<dt class="text-xs text-base-content/70">PB single</dt>
					<dd class="font-mono text-lg tabular-nums">{fmt(timer.stats.single.best)}</dd>
				</div>
			</dl>

			{#if timer.syncStatus === 'paused'}
				<p class="flex items-center gap-2 text-xs text-base-content/70" data-testid="sync-paused">
					<span class="badge badge-sm badge-warning">Sync paused</span>
					Your solves are saved on this device and will sync later.
				</p>
			{/if}

			{#if scramble && !manual}
				<ScramblePreview
					eventId={timer.eventId}
					{scramble}
					open={timer.settings.preview}
					ontoggle={(open) =>
						open !== timer.settings.preview && timer.saveSettings({ preview: open })}
				/>
			{/if}
		{/if}
	</section>

	{#if !ui.focus && timer.loaded}
		<aside class="flex flex-col gap-4" aria-label="Session">
			<div class="card border border-base-300 bg-base-100">
				<div class="card-body gap-3 p-4">
					<div class="flex items-center justify-between gap-2">
						<h2 class="card-title text-base">{eventLabel(timer.eventId)} solves</h2>
						<a class="link text-sm" href={resolve('/stats')}>All stats</a>
					</div>
					{#if recent.length === 0}
						<p class="text-sm text-base-content/70" data-testid="empty">
							{touch
								? 'No solves yet. Tap and hold to start.'
								: 'No solves yet. Press space to start.'}
						</p>
					{:else}
						<ol class="flex flex-col gap-1" data-testid="recent-solves">
							{#each recent as s, i (s.clientId)}
								<li class="flex justify-between font-mono text-sm tabular-nums">
									<span class="text-base-content/70">{timer.solves.length - i}.</span>
									<span>{formatSolve(timer.eventId, s)}</span>
								</li>
							{/each}
						</ol>
					{/if}
				</div>
			</div>

			<fieldset class="fieldset rounded-box border border-base-300 bg-base-100 p-4">
				<legend class="fieldset-legend">Timer settings</legend>
				<label class="label justify-between text-base-content">
					WCA inspection (15 s)
					<input
						type="checkbox"
						class="toggle"
						checked={timer.settings.inspection}
						onchange={(e) => timer.saveSettings({ inspection: e.currentTarget.checked })}
					/>
				</label>
				<label class="label justify-between text-base-content">
					Sound cues
					<input
						type="checkbox"
						class="toggle"
						checked={timer.settings.sound}
						onchange={(e) => timer.saveSettings({ sound: e.currentTarget.checked })}
					/>
				</label>
				<p class="text-xs text-base-content/70">Hold time is 0.3 s. BLD events skip inspection.</p>
			</fieldset>
		</aside>
	{/if}
</div>
