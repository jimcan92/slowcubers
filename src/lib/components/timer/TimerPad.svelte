<script lang="ts">
	import { onMount } from 'svelte';
	import {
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
			}, 300);
		}
		sync();
		if (machine.active) loop();
	}

	function release(t: number) {
		clearTimeout(holdTimer);
		machine.release(t);
		sync();
		if (machine.active) loop();
	}

	function isField(target: EventTarget | null): boolean {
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
				machine.cancel();
				sync();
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
		press(stamp(e));
	}

	function onpointerup(e: PointerEvent) {
		release(stamp(e));
	}

	/** Any touch or click anywhere stops a running solve. */
	function onwindowpointerdown(e: PointerEvent) {
		if (machine.phase === 'running' && !btn?.contains(e.target as Node)) {
			e.preventDefault();
			press(stamp(e));
		}
	}

	onMount(() => () => {
		cancelAnimationFrame(raf);
		clearTimeout(holdTimer);
		audio?.close().catch(() => {});
	});

	const fromInspection = $derived(
		phase === 'inspecting' || ((phase === 'holding' || phase === 'ready') && inspectionMs > 0)
	);
	const secondsLeft = $derived(Math.ceil((INSPECTION_MS - inspectionMs) / 1000));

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

<svelte:window {onkeydown} {onkeyup} onpointerdown={onwindowpointerdown} />

<button
	bind:this={btn}
	type="button"
	data-phase={phase}
	aria-disabled={disabled && (phase === 'idle' || phase === 'stopped') ? 'true' : undefined}
	class={[
		'card card-border w-full flex-1 touch-none items-center justify-center gap-2 bg-base-200 px-4 py-8 select-none',
		phase === 'running' || phase === 'inspecting' || phase === 'holding' || phase === 'ready'
			? 'min-h-[calc(100dvh-2rem)]'
			: 'min-h-56 sm:min-h-72',
		disabled && phase === 'idle' && 'cursor-wait'
	]}
	{onpointerdown}
	{onpointerup}
	onpointercancel={onpointerup}
	oncontextmenu={(e) => e.preventDefault()}
>
	<span
		class={[
			'font-mono leading-none font-bold tabular-nums',
			display.length > 6 ? 'text-5xl sm:text-7xl lg:text-8xl' : 'text-7xl sm:text-8xl lg:text-9xl',
			phase === 'holding' && 'text-error',
			phase === 'ready' && 'text-success'
		]}
		data-testid="time"
	>
		{display}
	</span>
	<span class="text-center font-medium" data-testid="phase-label">
		{label}
	</span>
	{#if warning}
		<span class="badge badge-lg badge-warning" data-testid="warning">{warning}</span>
	{/if}
</button>
<p class="sr-only" aria-live="polite" data-testid="announce">{announce}</p>
