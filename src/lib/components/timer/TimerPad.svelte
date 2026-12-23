<script lang="ts">
	import { onMount } from 'svelte';
	import type { Size } from '#lib/states/timer.svelte.ts';
	import {
		HOLD_MS,
		INSPECTION_MS,
		TimerMachine,
		type Phase,
		type SolveResult,
		type Warning
	} from '#lib/timer/machine.ts';
	import { formatResult } from '#lib/timer/stats.ts';

	let {
		inspection = true,
		disabled = false,
		sound = true,
		touch = false,
		now,
		stoppedText,
		hideTime = false,
		holdMs = HOLD_MS,
		size = 'm',
		onsolve,
		onphase
	}: {
		inspection?: boolean;
		/** True until a scramble is shown: the timer cannot start. */
		disabled?: boolean;
		sound?: boolean;
		/** Phone wording ("Tap and hold") instead of keyboard wording. */
		touch?: boolean;
		/** Clock override for tests; the default uses event timestamps and performance.now(). */
		now?: () => number;
		/** Shown in place of the result after a stop, e.g. once a penalty is edited. */
		stoppedText?: string;
		/** Show "Solving" instead of the running time. Inspection and the final time still show. */
		hideTime?: boolean;
		/** How long to hold before the timer is ready. */
		holdMs?: number;
		size?: Size;
		onsolve?: (result: SolveResult) => void;
		onphase?: (phase: Phase) => void;
	} = $props();

	const clock = () => (now ? now() : performance.now());

	let phase = $state<Phase>('idle');
	let runningMs = $state(0);
	let inspectionMs = $state(0);
	let warning = $state('');
	let announce = $state('');
	let result = $state<SolveResult | null>(null);
	let btn = $state<HTMLButtonElement>();

	/** The press that stopped the solve still has a click coming; see onclickcapture. */
	let swallowClick = false;

	let raf = 0;
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let audio: AudioContext | undefined;

	const machine = new TimerMachine({
		now: clock,
		onChange: (p) => onphase?.(p),
		onWarning: warn,
		onSolve: solved
	});

	function stamp(e: Event): number {
		if (now) return now();
		const t = performance.now();
		// event.timeStamp shares performance.now()'s origin; distrust it if it disagrees.
		return e.timeStamp > 0 && t - e.timeStamp >= 0 && t - e.timeStamp < 100 ? e.timeStamp : t;
	}

	function beep(freq: number) {
		if (!sound) return;
		try {
			audio ??= new AudioContext();
			const osc = audio.createOscillator();
			const gain = audio.createGain();
			osc.frequency.value = freq;
			gain.gain.value = 0.15;
			osc.connect(gain).connect(audio.destination);
			osc.start();
			osc.stop(audio.currentTime + 0.15);
		} catch {
			// No WebAudio: the text and vibration cues still show.
		}
	}

	function warn(seconds: Warning) {
		warning = `${seconds} seconds`;
		beep(seconds === 8 ? 660 : 880);
		navigator.vibrate?.(seconds === 8 ? 100 : [100, 80, 100]);
	}

	function solved(r: SolveResult) {
		result = r;
		const text =
			r.penalty === 'dnf' ? 'DNF' : formatResult(r.timeMs + (r.penalty === 'plus2' ? 2000 : 0));
		announce =
			r.penalty === 'plus2' ? `Time ${text}, including a 2 second penalty` : `Time ${text}`;
		onsolve?.(r);
	}

	function sync() {
		const t = clock();
		phase = machine.phase;
		runningMs = machine.elapsed(t);
		inspectionMs = machine.inspectionElapsed(t);
		if (!machine.active) cancelAnimationFrame(raf);
		if (phase !== 'inspecting' && phase !== 'holding' && phase !== 'ready') warning = '';
	}

	function frame() {
		machine.tick(clock());
		sync();
		if (machine.active) raf = requestAnimationFrame(frame);
	}

	function loop() {
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(frame);
	}

	function press(t: number) {
		if (disabled && !machine.active) return;
		if (!machine.active) {
			machine.inspection = inspection;
			machine.holdMs = holdMs;
			announce = '';
			if (sound && !audio) {
				try {
					audio = new AudioContext();
				} catch {
					// ignore
				}
			}
		}
		machine.press(t);
		if (machine.phase === 'holding') {
			clearTimeout(holdTimer);
			holdTimer = setTimeout(() => {
				machine.tick(clock());
				sync();
			}, holdMs);
		}
		sync();
		if (machine.active) loop();
	}

	function release(t: number, lost = false) {
		clearTimeout(holdTimer);
		machine.release(t, lost);
		sync();
		if (machine.active) loop();
	}

	/** Abandon an inspection or hold; a running solve goes on. */
	export function cancel() {
		clearTimeout(holdTimer);
		machine.cancel();
		sync();
	}

	function isField(target: EventTarget | null): boolean {
		// Behind an open dialog, Space belongs to the dialog.
		if (document.querySelector('dialog[open]')) return true;
		const el = target as HTMLElement | null;
		if (!el || el === btn || !el.closest) return false;
		return !!el.closest(
			'input, select, textarea, button, a, [role="button"], dialog, summary, [contenteditable]'
		);
	}

	function isTimerKey(e: KeyboardEvent): boolean {
		if (e.code === 'Space' || e.key === ' ') return !isField(e.target);
		return e.key === 'Enter' && e.target === btn;
	}

	function onkeydown(e: KeyboardEvent) {
		if (machine.phase === 'running') {
			if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
			e.preventDefault();
			press(stamp(e));
			return;
		}
		if (e.key === 'Escape') {
			if (machine.active) {
				e.preventDefault();
				cancel();
			}
			return;
		}
		if (!isTimerKey(e)) return;
		e.preventDefault();
		if (!e.repeat) press(stamp(e));
	}

	function onkeyup(e: KeyboardEvent) {
		if (!isTimerKey(e)) return;
		e.preventDefault();
		release(stamp(e));
	}

	function onpointerdown(e: PointerEvent) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		try {
			btn?.setPointerCapture(e.pointerId);
		} catch {
			// Capture is optional.
		}
		if (machine.phase === 'running') swallowClick = true;
		press(stamp(e));
	}

	function onpointerup(e: PointerEvent) {
		release(stamp(e));
	}

	/** Any touch or click anywhere stops a running solve. */
	function onwindowpointerdown(e: PointerEvent) {
		if (machine.phase === 'running' && !btn?.contains(e.target as Node)) {
			e.preventDefault();
			swallowClick = true;
			press(stamp(e));
		}
	}

	/** A new press, but not a second finger of the stopping one, may click again. */
	function onpointerdowncapture(e: PointerEvent) {
		if (e.isPrimary) swallowClick = false;
	}

	/**
	 * Stopping brings the page's buttons back under the finger, and the browser sends the tap's click
	 * to whatever is there on release. That tap only stops the timer.
	 */
	function onclickcapture(e: MouseEvent) {
		// Clicks from the keyboard or a screen reader have no detail.
		if (!swallowClick || e.detail === 0) return;
		swallowClick = false;
		e.preventDefault();
		e.stopPropagation();
	}

	onMount(() => () => {
		cancelAnimationFrame(raf);
		clearTimeout(holdTimer);
		audio?.close().catch(() => {});
	});

	const active = $derived(phase !== 'idle' && phase !== 'stopped');

	let shift = $state('none');
	function place() {
		if (!active || !btn) {
			shift = 'none';
			return;
		}
		// The button itself never moves, so this is right in the middle of a glide too.
		const r = btn.getBoundingClientRect();
		const x = Math.round(innerWidth / 2 - (r.left + r.width / 2));
		const y = Math.round(innerHeight / 2 - (r.top + r.height / 2));
		shift = `translate(${x}px, ${y}px)`;
	}
	$effect(place);

	const fromInspection = $derived(
		phase === 'inspecting' || ((phase === 'holding' || phase === 'ready') && inspectionMs > 0)
	);
	const secondsLeft = $derived(Math.ceil((INSPECTION_MS - inspectionMs) / 1000));

	const FACTOR: Record<Size, number> = { s: 0.75, m: 1, l: 1.25, xl: 1.5 };

	const display = $derived.by(() => {
		if (fromInspection) return secondsLeft > 0 ? String(secondsLeft) : '+2';
		if (phase === 'running' && hideTime) return 'Solving';
		if (phase === 'running') return formatResult(Math.floor(runningMs / 10) * 10);
		if (phase === 'stopped' && result) {
			if (stoppedText) return stoppedText;
			if (result.penalty === 'dnf') return 'DNF';
			return result.penalty === 'plus2'
				? `${formatResult(result.timeMs + 2000)}+`
				: formatResult(result.timeMs);
		}
		return '0.00';
	});

	const label = $derived.by(() => {
		switch (phase) {
			case 'inspecting':
				return secondsLeft > 0 ? `Inspecting ${secondsLeft}` : 'Inspecting: start now (+2)';
			case 'holding':
				return 'Hold…';
			case 'ready':
				return 'Release to start';
			case 'running':
				return 'Solving';
			case 'stopped':
				return touch
					? 'Done. Tap and hold for the next solve'
					: 'Done. Hold Space for the next solve';
			default:
				if (disabled) return 'Waiting for the scramble…';
				if (!inspection) return touch ? 'Tap and hold to start' : 'Hold Space to start';
				return touch
					? 'Tap to inspect, then tap and hold to start'
					: 'Press Space to inspect, then hold Space to start';
		}
	});
</script>

<svelte:window
	onresize={place}
	{onkeydown}
	{onkeyup}
	{onpointerdowncapture}
	onpointerdown={onwindowpointerdown}
	{onclickcapture}
/>

<button
	bind:this={btn}
	type="button"
	data-phase={phase}
	aria-disabled={disabled && (phase === 'idle' || phase === 'stopped') ? 'true' : undefined}
	class={[
		'pad relative flex w-full min-h-0 flex-1 cursor-pointer touch-none flex-col items-center justify-center gap-3 rounded-box select-none',
		// While active the whole screen is the pad, without moving the digits.
		active && 'z-40 before:fixed before:inset-0',
		disabled && phase === 'idle' && 'cursor-wait'
	]}
	{onpointerdown}
	{onpointerup}
	onpointercancel={(e) => release(stamp(e), true)}
	oncontextmenu={(e) => e.preventDefault()}
>
	<!-- Everything around the pad hides while active, so the pad's middle is no longer the screen's:
	     glide there, and back after the solve. -->
	<span class="glide relative flex w-full flex-col items-center gap-3" style:transform={shift}>
		<span class="digits block w-full text-center">
			<span
				class={[
					'time font-mono leading-none font-bold tabular-nums',
					phase === 'holding' && 'text-error',
					phase === 'ready' && 'text-success',
					phase === 'inspecting' && 'text-warning'
				]}
				style:--factor={FACTOR[size]}
				style:--chars={Math.max(4, display.length)}
				data-testid="time"
			>
				{display}
			</span>
		</span>
		<!-- With the time hidden the big text already says "Solving". -->
		<span
			class={[
				'px-4 text-center text-sm text-base-content/70',
				phase === 'running' && hideTime && 'invisible'
			]}
			data-testid="phase-label"
		>
			{label}
		</span>
		{#if warning}
			<span class="warning badge badge-lg badge-warning" data-testid="warning">{warning}</span>
		{/if}
	</span>
</button>
<p class="sr-only" aria-live="polite" data-testid="announce">{announce}</p>

<style>
	/* Reduced motion turns this into a jump (see app.css). */
	.glide {
		transition: transform 400ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.digits {
		container-type: inline-size;
	}
	.time {
		--base: 4.5rem;
		/* A digit in the mono font is 0.6em wide: long results shrink to fit the pad. */
		font-size: min(calc(var(--base) * var(--factor)), calc(100cqw / (var(--chars) * 0.62)));
	}
	@media (min-width: 640px) {
		.time {
			--base: 6.5rem;
		}
	}
	@media (min-width: 1024px) {
		.time {
			--base: 9.5rem;
		}
	}
	/* A phone on its side has little height (see `sideways` in the timer page). */
	@media (min-width: 560px) and (max-width: 1023px) and (max-height: 500px) {
		.pad {
			/* Never less than its text: the scramble gives way instead. */
			min-height: auto;
		}
		.time {
			/* A box as high as its line, not the font's taller one. */
			display: inline-block;
			vertical-align: top;
			font-size: min(20dvh, calc(100cqw / (var(--chars) * 0.62)));
		}
		.digits {
			/* Long results are smaller, but take the same room. */
			min-height: 20dvh;
		}
		.warning {
			/* Out of the flow, so the pad keeps its height when it shows. */
			position: absolute;
			top: calc(100% + 0.75rem);
		}
	}
</style>
