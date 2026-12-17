<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsIcon from '@lucide/svelte/icons/settings';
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
	import { keepAwake } from '#lib/utils/wake-lock.ts';
	import { eventLabel, isManualEvent, usesInspection, type EventId } from '#lib/timer/events.ts';
	import { getScramble, prefetchScramble } from '#lib/timer/scrambler.ts';
	import type { Phase, SolveResult } from '#lib/timer/machine.ts';
	import { formatFor, formatSolve } from '#lib/timer/stats.ts';

	let scramble = $state('');
	let scrambling = $state(false);
	let touch = $state(false);
	let padSolveId = $state<string>();
	let scrambleRun = 0;
	let settingsDialog = $state<HTMLDialogElement>();
	let settingsTrigger = $state<HTMLButtonElement>();
	let closedByPointer = false;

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
		// Keep the display on during inspection and the solve.
		void keepAwake(ui.focus);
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
		return () => {
			ui.focus = false;
			void keepAwake(false);
		};
	});
</script>

<svelte:head><title>Timer · SlowCubers</title></svelte:head>

<h1 class="sr-only">Timer</h1>

<section class="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3" aria-label="Timer">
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
			<button
				bind:this={settingsTrigger}
				type="button"
				class="btn btn-square btn-ghost"
				aria-label="Timer settings"
				aria-haspopup="dialog"
				onclick={() => settingsDialog?.showModal()}
			>
				<SettingsIcon class="size-5" />
			</button>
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
			hideTime={timer.settings.hideTime}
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

		<dl
			class="stats stats-vertical w-full bg-base-200 text-center sm:stats-horizontal"
			data-testid="quick-stats"
		>
			<div class="stat">
				<dt class="stat-title text-base-content">Ao5</dt>
				<dd class="stat-value font-mono tabular-nums">{fmt(timer.stats.ao5.current)}</dd>
			</div>
			<div class="stat">
				<dt class="stat-title text-base-content">Ao12</dt>
				<dd class="stat-value font-mono tabular-nums">{fmt(timer.stats.ao12.current)}</dd>
			</div>
			<div class="stat">
				<dt class="stat-title text-base-content">PB single</dt>
				<dd class="stat-value font-mono tabular-nums">{fmt(timer.stats.single.best)}</dd>
			</div>
		</dl>

		{#if timer.syncStatus === 'paused'}
			<p class="flex items-center gap-2 text-xs text-base-content/70" data-testid="sync-paused">
				<span class="badge badge-sm badge-warning">Sync paused</span>
				Your solves are saved on this device and will sync later.
			</p>
		{/if}

		<details
			class="collapse-arrow collapse border border-base-300 bg-base-100"
			data-testid="solves-panel"
		>
			<!-- After a mouse/touch toggle, give Space back to the timer. -->
			<summary
				class="collapse-title"
				onclick={(e) => {
					if (e.detail > 0) e.currentTarget.blur();
				}}
			>
				{eventLabel(timer.eventId)} solves
			</summary>
			<div class="collapse-content">
				{#if recent.length === 0}
					<p class="text-base-content/70" data-testid="empty">
						No solves yet. Your times show up here.
					</p>
				{:else}
					<ol class="list" data-testid="recent-solves">
						{#each recent as s, i (s.clientId)}
							<li class="list-row font-mono tabular-nums">
								<span class="list-col-grow">{timer.solves.length - i}.</span>
								<span>{formatSolve(timer.eventId, s)}</span>
							</li>
						{/each}
					</ol>
				{/if}
				<a class="link" href={resolve('/stats')}>All stats</a>
			</div>
		</details>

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

<dialog
	bind:this={settingsDialog}
	class="modal"
	aria-labelledby="timer-settings-title"
	onclose={() => {
		// After a mouse/touch close, give Space back to the timer instead of the gear button.
		if (closedByPointer) settingsTrigger?.blur();
		closedByPointer = false;
	}}
>
	<div class="modal-box">
		<h2 id="timer-settings-title" class="text-lg font-bold">Timer settings</h2>
		<fieldset class="fieldset">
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
			<label class="label justify-between text-base-content">
				Hide time while solving
				<input
					type="checkbox"
					class="toggle"
					checked={timer.settings.hideTime}
					onchange={(e) => timer.saveSettings({ hideTime: e.currentTarget.checked })}
				/>
			</label>
			<p class="text-base-content/70">Hold time is 0.3 s. BLD events skip inspection.</p>
		</fieldset>
		<div class="modal-action">
			<form method="dialog">
				<button class="btn" onclick={(e) => (closedByPointer = e.detail > 0)}>Done</button>
			</form>
		</div>
	</div>
	<form method="dialog" class="modal-backdrop">
		<button tabindex="-1" onclick={(e) => (closedByPointer = e.detail > 0)}>close</button>
	</form>
</dialog>
