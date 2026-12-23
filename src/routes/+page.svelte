<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { MediaQuery } from 'svelte/reactivity';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import LastSolveActions from '#lib/components/timer/LastSolveActions.svelte';
	import ManualEntry from '#lib/components/timer/ManualEntry.svelte';
	import ScrambleBox from '#lib/components/timer/ScrambleBox.svelte';
	import ScramblePreview from '#lib/components/timer/ScramblePreview.svelte';
	import SessionPanel from '#lib/components/timer/SessionPanel.svelte';
	import SessionPicker from '#lib/components/timer/SessionPicker.svelte';
	import TimerDialogs from '#lib/components/timer/TimerDialogs.svelte';
	import TimerPad from '#lib/components/timer/TimerPad.svelte';
	import TrendChart from '#lib/components/timer/TrendChart.svelte';
	import { deleteSolve } from '#lib/states/solve-actions.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { isManualEvent, usesInspection, type EventId } from '#lib/timer/events.ts';
	import { getScramble, prefetchScramble } from '#lib/timer/scrambler.ts';
	import type { Penalty, Phase, SolveResult } from '#lib/timer/machine.ts';
	import { formatFor, formatSolve, newestMark, type StatKey } from '#lib/timer/stats.ts';

	const desktop = new MediaQuery('min-width: 1024px');
	/** Small phones, landscape: the drawing is a thumbnail beside the stats, to leave the timer room. */
	const short = new MediaQuery('max-height: 660px');
	/** A phone on its side: the buttons and stats go beside the timer. Matches the CSS in TimerPad. */
	const sideways = new MediaQuery(
		'(min-width: 560px) and (max-width: 1023px) and (max-height: 500px)'
	);
	/** Phones show the solves in place of the timer, which stays mounted but must not react. */
	const panelOnly = $derived(!desktop.current && ui.panel);

	let scramble = $state('');
	let scrambling = $state(false);
	let zoomed = $state(false);
	let touch = $state(false);
	let padSolveId = $state<string>();
	let scrambleRun = 0;
	let pad = $state<TimerPad>();
	/** The last input was a mouse or touch, not the keyboard. */
	let pointer = false;

	const manual = $derived(isManualEvent(timer.eventId));
	const padSolve = $derived(
		padSolveId && timer.last?.clientId === padSolveId ? timer.last : undefined
	);
	const stoppedText = $derived(padSolve && formatSolve(timer.eventId, padSolve));
	/** Records the solve on the pad beat; undefined until it is saved and they are known. */
	const records = $derived.by(() => {
		if (!padSolveId || !timer.beaten) return undefined;
		return padSolve ? timer.beaten : { pbs: [], session: [] };
	});
	/** Whether the newest solve set it, for the stats. */
	const mark = (key: StatKey) => newestMark(timer.stats, timer.pbs, key);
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

	/**
	 * On touch screens an inspection gets its own history entry, so going back cancels it instead of
	 * leaving the page. `leaving`: we go back ourselves to drop the entry once the solve is over.
	 */
	let guard: 'none' | 'on' | 'leaving' = 'none';
	let phase: Phase = 'idle';

	/** Runs on the finger's release: browsers skip entries made before a real tap. */
	function guardBack() {
		if (!touch || phase !== 'inspecting' || guard !== 'none') return;
		guard = 'on';
		pushState('', {});
	}

	function onpopstate() {
		const back = guard === 'on';
		guard = 'none';
		if (back) pad?.cancel();
		else guardBack();
	}

	function onphase(p: Phase) {
		phase = p;
		if (guard === 'on' && (p === 'idle' || p === 'stopped')) {
			guard = 'leaving';
			history.back();
		}
		ui.focus = p === 'inspecting' || p === 'holding' || p === 'ready' || p === 'running';
		// Make the next scramble while the user solves, so it shows as soon as they stop.
		if (p === 'running') prefetchScramble(timer.eventId);
	}

	async function onsolve(result: SolveResult, source: 'timer' | 'manual' = 'timer') {
		const used = scramble;
		padSolveId = undefined;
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
		await timer.selectEvent(id);
	}

	// Whatever changed the event (the picker, an import): a new scramble, and no old result.
	let scrambledFor = '';
	$effect(() => {
		if (!timer.loaded || timer.eventId === scrambledFor) return;
		scrambledFor = timer.eventId;
		padSolveId = undefined;
		void nextScramble();
	});

	// Turning a tablet mid-solve must not bring back a phone panel opened earlier.
	$effect(() => {
		if (desktop.current) ui.panel = false;
	});

	/** Alt shortcuts only, so a key slammed to stop the timer never edits a solve. */
	function onkeydown(e: KeyboardEvent) {
		pointer = false;
		if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.defaultPrevented) return;
		if (panelOnly || ui.focus || !timer.loaded || document.querySelector('dialog[open]')) return;
		if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
		const penalty = (p: Penalty) => timer.last && void timer.setPenalty(timer.last.clientId, p);
		const run: Record<string, () => unknown> = {
			KeyN: () => !scrambling && nextScramble(),
			Digit1: () => penalty('none'),
			Digit2: () => penalty('plus2'),
			Digit3: () => penalty('dnf'),
			KeyZ: () => timer.last && deleteSolve(timer.last.clientId)
		};
		if (!run[e.code]) return;
		e.preventDefault();
		run[e.code]();
	}

	/** After a mouse or touch, give Space back to the timer instead of the clicked control. */
	function releaseFocus(e: Event) {
		const el = e.target as HTMLElement | null;
		if (e.type === 'change' ? pointer && el?.tagName === 'SELECT' : (e as MouseEvent).detail > 0) {
			(document.activeElement as HTMLElement | null)?.blur();
		}
	}

	onMount(() => {
		touch = matchMedia('(pointer: coarse)').matches;
		ui.toolbar = toolbar;
		ui.yieldPress = () => pad?.yieldPress() ?? true;
		timer.init().catch(() => toasts.show('Could not open saved solves.', { kind: 'error' }));
		return () => {
			ui.toolbar = undefined;
			ui.yieldPress = undefined;
			ui.panel = false;
			ui.solve = undefined;
			ui.average = undefined;
			ui.focus = false;
		};
	});
</script>

<svelte:head><title>Timer · SlowCubers</title></svelte:head>

<svelte:window
	{onkeydown}
	{onpopstate}
	onpointerup={guardBack}
	onpointerdowncapture={() => (pointer = true)}
	onclickcapture={(e) => (e.target as HTMLElement).closest('button, a, summary') && releaseFocus(e)}
	onchange={releaseFocus}
/>

{#snippet settingsButton()}
	<button
		type="button"
		class="btn btn-square btn-ghost"
		aria-label="Timer settings"
		title="Timer settings"
		aria-haspopup="dialog"
		onclick={() => (ui.dialog = 'settings')}
	>
		<SettingsIcon class="size-5" />
	</button>
{/snippet}

<!-- The phone header (see +layout.svelte). -->
{#snippet toolbar()}
	{@render settingsButton()}
	<EventPicker value={timer.eventId} onchange={changeEvent} />
	<!-- The panel has its own session picker. -->
	{#if timer.loaded && !panelOnly}
		<SessionPicker
			compact
			sessions={timer.sessions}
			value={timer.sessionId}
			onselect={(id) => timer.selectSession(id)}
		/>
	{:else}
		<span class="flex-1"></span>
	{/if}
{/snippet}

{#snippet stat(label: string, value: string, key: StatKey, onclick?: () => void)}
	{@const record = mark(key)}
	<button
		type="button"
		class="flex min-h-14 flex-col items-center justify-center rounded-field bg-base-200 px-1 enabled:cursor-pointer"
		disabled={!onclick}
		{onclick}
	>
		<span class="text-xs text-base-content/70">{label}</span>
		<span
			class={[
				'font-mono font-semibold tabular-nums',
				record === 'pb' && 'pb-best',
				record === 'session' && 'session-best',
				// Times from a minute up get smaller, so they fit beside the thumbnail.
				!short.current || value.length < 7 ? 'text-lg' : value.length < 8 ? 'text-base' : 'text-sm'
			]}
		>
			{value}
		</span>
		{#if record}
			<span class="sr-only">{record === 'pb' ? 'new PB' : 'new session best'}</span>
		{/if}
	</button>
{/snippet}

<h1 class="sr-only">Timer</h1>

<div class="flex min-h-0 flex-1">
	<section
		class={[
			panelOnly ? 'hidden' : 'flex',
			'min-w-0 flex-1 gap-2 px-3 pb-3 lg:gap-3 lg:p-4',
			!sideways.current && 'flex-col'
		]}
		aria-label="Timer"
	>
		<div class={sideways.current ? 'flex min-w-0 flex-1 flex-col gap-2' : 'contents'}>
			<!-- On its side: a fixed height, less when the timer needs the room. The scramble in it never
			     changes that, so nothing overlaps and the digits stay put. -->
			<div
				class={[
					'flex gap-2',
					sideways.current ? 'min-h-0 basis-[30dvh]' : 'items-start',
					ui.focus && 'invisible'
				]}
			>
				{#if desktop.current}
					<EventPicker value={timer.eventId} onchange={changeEvent} />
				{/if}
				<div class="flex min-w-0 flex-1">
					<ScrambleBox
						bind:zoomed
						eventId={timer.eventId}
						{scramble}
						loading={scrambling}
						size={timer.settings.scrambleSize}
						onnext={nextScramble}
					/>
				</div>
				{#if desktop.current}{@render settingsButton()}{/if}
			</div>

			{#if !timer.loaded}
				<Skeleton rows={2} label="Loading timer" />
			{:else if manual}
				<div class="grid flex-1 place-items-center">
					<ManualEntry disabled={!scramble} onsubmit={onmanual} />
				</div>
			{:else}
				<TimerPad
					bind:this={pad}
					inspection={usesInspection(timer.eventId, timer.settings.inspection)}
					disabled={!scramble || panelOnly}
					sound={timer.settings.sound}
					hideTime={timer.settings.hideTime}
					holdMs={timer.settings.holdMs}
					size={timer.settings.timerSize}
					{touch}
					{stoppedText}
					{records}
					{onphase}
					onsolve={(r) => onsolve(r)}
				/>
			{/if}
		</div>
		<div
			class={sideways.current ? 'flex w-64 shrink-0 flex-col gap-2 overflow-y-auto' : 'contents'}
		>
			{#if timer.loaded}
				<!-- The row keeps its height without a solve, so the digits stay put after the first one. -->
				<div class={['min-h-10', ui.focus && 'invisible']}>
					{#if timer.last}
						<LastSolveActions
							solve={timer.last}
							onpenalty={(p) => timer.setPenalty(timer.last!.clientId, p)}
							ondelete={() => deleteSolve(timer.last!.clientId)}
						/>
					{:else if pwa.offered && !desktop.current}
						<!-- Phones have no room for it in the header here. -->
						<div class="flex justify-center">
							<button
								type="button"
								class="btn btn-soft btn-primary"
								aria-haspopup="dialog"
								onclick={() => (pwa.dialog = true)}
							>
								<DownloadIcon class="size-4" aria-hidden="true" />Install app
							</button>
						</div>
					{/if}
				</div>

				{#if timer.syncStatus === 'paused'}
					<p
						class={[
							'flex items-center justify-center gap-2 text-xs text-base-content/70',
							ui.focus && 'invisible'
						]}
						data-testid="sync-paused"
					>
						<span class="badge badge-sm badge-warning">Sync paused</span>
						Your solves are saved on this device and will sync later.
					</p>
				{/if}

				{#if desktop.current}
					<div class={['flex h-44 gap-4', ui.focus && 'invisible']}>
						<div class="min-w-0 flex-1 rounded-box bg-base-200 p-3">
							{#if timer.solves.length > 1}
								<TrendChart results={timer.results} series={timer.stats.series} format={fmt}>
									{#snippet link()}
										<a
											href={resolve('/stats')}
											class="flex link items-center gap-1 text-base-content"
										>
											View stats<ArrowRightIcon class="size-3" aria-hidden="true" />
										</a>
									{/snippet}
								</TrendChart>
							{:else}
								<p class="grid h-full place-items-center text-sm text-base-content/70">
									Your trend shows up after two solves.
								</p>
							{/if}
						</div>
						{#if timer.settings.preview && !manual}
							<div class="w-64 shrink-0 rounded-box bg-base-200 p-3">
								{#if scramble}
									<ScramblePreview
										eventId={timer.eventId}
										{scramble}
										class="h-38"
										onclick={() => (zoomed = true)}
									/>
								{/if}
							</div>
						{/if}
					</div>
				{:else}
					<div class={['flex gap-2', sideways.current && 'flex-col', ui.focus && 'invisible']}>
						<div
							class={['grid min-w-0 grid-cols-3 gap-2', !sideways.current && 'flex-1']}
							data-testid="quick-stats"
						>
							{@render stat(
								'Ao5',
								fmt(timer.stats.ao5.current),
								'ao5',
								timer.stats.ao5.current === undefined
									? undefined
									: () => (ui.average = { key: 'ao5', end: timer.solves.length - 1 })
							)}
							{@render stat(
								'Ao12',
								fmt(timer.stats.ao12.current),
								'ao12',
								timer.stats.ao12.current === undefined
									? undefined
									: () => (ui.average = { key: 'ao12', end: timer.solves.length - 1 })
							)}
							{@render stat(
								'Best',
								fmt(timer.stats.single.best),
								'single',
								timer.stats.bestAt.single === undefined
									? undefined
									: () => (ui.solve = timer.solves[timer.stats.bestAt.single!]?.clientId)
							)}
						</div>
						{#if short.current && timer.settings.preview && !manual}
							<div
								class={['h-14 shrink-0 rounded-field bg-base-200 p-1', !sideways.current && 'w-20']}
							>
								{#if scramble}
									<ScramblePreview
										eventId={timer.eventId}
										{scramble}
										class="h-12"
										onclick={() => (zoomed = true)}
									/>
								{/if}
							</div>
						{/if}
					</div>
					{#if !short.current && timer.settings.preview && !manual}
						<div class={['h-28', ui.focus && 'invisible']}>
							{#if scramble}
								<ScramblePreview
									eventId={timer.eventId}
									{scramble}
									class="h-28"
									onclick={() => (zoomed = true)}
								/>
							{/if}
						</div>
					{/if}
				{/if}
			{/if}
		</div>
	</section>
	{#if desktop.current ? timer.settings.panel : ui.panel}
		<aside
			class={[
				'min-h-0 overflow-y-auto p-4',
				desktop.current ? 'w-80 shrink-0 border-l border-base-300' : 'min-w-0 flex-1',
				ui.focus && 'invisible'
			]}
			aria-label="Session"
		>
			{#if timer.loaded}
				<SessionPanel scroll />
			{:else}
				<Skeleton rows={4} label="Loading solves" />
			{/if}
		</aside>
	{/if}
</div>

<TimerDialogs />
