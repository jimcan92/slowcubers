<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import HandIcon from '@lucide/svelte/icons/hand';
	import { menuOpen, SolveClock } from '#lib/states/solve-clock.svelte.ts';
	import { HOLD_MS, type Phase, type SolveResult } from '#lib/timer/machine.ts';
	import type { Beaten } from '#lib/timer/stats.ts';
	import PbBurst from './PbBurst.svelte';

	/** A timer for a phone that lies flat, with a pad for each hand. Fills its parent. */
	let {
		inspection = true,
		disabled = false,
		sound = true,
		hideTime = false,
		holdMs = HOLD_MS,
		now,
		stoppedText,
		records,
		top,
		children,
		onsolve,
		onphase
	}: {
		// As in TimerPad.
		inspection?: boolean;
		disabled?: boolean;
		sound?: boolean;
		hideTime?: boolean;
		holdMs?: number;
		now?: () => number;
		stoppedText?: string;
		records?: Beaten;
		/** Above the pads, and below the time: hidden from the inspection to the stop. */
		top?: Snippet;
		children?: Snippet;
		onsolve?: (result: SolveResult) => void;
		onphase?: (phase: Phase) => void;
	} = $props();

	type Side = 'left' | 'right';
	/**
	 * The fingers that count, and their side: a hand may touch with more than one. Emptied when both
	 * hands must be put down anew, although some may still be down.
	 */
	const fingers = new SvelteMap<number, Side>();
	const isDown = (side: Side) => [...fingers.values()].includes(side);
	const bothDown = () => isDown('left') && isDown('right');

	const clock = new SolveClock({
		get inspection() {
			return inspection;
		},
		get disabled() {
			return disabled;
		},
		get sound() {
			return sound;
		},
		get hideTime() {
			return hideTime;
		},
		get holdMs() {
			return holdMs;
		},
		get stoppedText() {
			return stoppedText;
		},
		get records() {
			return records;
		},
		get now() {
			return now;
		},
		onsolve: (r) => onsolve?.(r),
		onphase: (p) => {
			// The inspection can also run out with the hands down: they are no new press either.
			if (p === 'stopped' && fingers.size) stops.stop(...fingers.keys());
			// The hand that stays down after the start is not half of the stop.
			if (p === 'stopped' || p === 'running') fingers.clear();
			onphase?.(p);
		}
	});
	const { stops } = clock;
	const { phase, active, display, pbText, sessionText, warning, celebrating } = $derived(clock);
	const running = $derived(phase === 'running');

	/** Back in the browser stops a running solve and abandons an inspection. */
	export function back() {
		clock.back();
		fingers.clear();
	}

	/** By the same rule as the CSS that turns the page: then its left side is at the top. */
	function half(e: PointerEvent): Side {
		const first =
			innerHeight >= innerWidth ? e.clientY < innerHeight / 2 : e.clientX < innerWidth / 2;
		return first ? 'left' : 'right';
	}

	function onpointerdowncapture(e: PointerEvent) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		const t = clock.stamp(e);
		// The first finger on the screen: all others are up, even if nobody saw it.
		if (e.isPrimary) allUp();
		if (stops.pointerdown(e, t, phase === 'stopped')) return;
		let side: Side | undefined;
		if (running) side = half(e);
		// A press beside an open menu only closes it.
		else if (active || !menuOpen())
			side = (e.target as Element).closest<HTMLElement>('[data-hand]')?.dataset.hand as Side;
		if (!side) return;
		e.preventDefault();
		const before = bothDown();
		fingers.set(e.pointerId, side);
		if (before || !bothDown()) return;
		clock.press(t);
		// One more time both, for the solve.
		if (phase === 'inspecting') fingers.clear();
	}

	/** Released, or `lost`: taken by the system. */
	function lift(e: PointerEvent, lost = false) {
		stops.gone(e.pointerId);
		const before = bothDown();
		fingers.delete(e.pointerId);
		if (before && !bothDown()) clock.release(clock.stamp(e), lost);
	}

	/** Not a release by the user, so it never starts the solve. */
	function allUp() {
		if (bothDown()) clock.release(now?.() ?? performance.now(), true);
		fingers.clear();
	}

	/** Releases are not reported to a window in the background. */
	function forget() {
		stops.forget();
		allUp();
	}

	function onkeydown(e: KeyboardEvent) {
		clock.keydown(e);
		// Escape ended the inspection or the hold.
		if (e.key === 'Escape' && !active) fingers.clear();
	}

	const label = $derived.by(() => {
		if (clock.label) return clock.label;
		if (disabled) return 'Waiting for the scramble…';
		if (isDown('left') !== isDown('right')) return 'Now the other hand';
		const how = inspection ? 'Both hands down and up to inspect' : 'Hold both hands down to start';
		return phase === 'stopped' ? `Done. ${how}` : how;
	});
</script>

<svelte:window
	{onkeydown}
	onkeyup={clock.keyup}
	{onpointerdowncapture}
	onpointerupcapture={(e) => lift(e)}
	onpointercancelcapture={(e) => lift(e, true)}
	onblur={forget}
	onclickcapture={stops.click}
/>
<svelte:document onvisibilitychange={forget} />

{#snippet pad(side: Side)}
	<!-- For touches only, which a screen reader does not pass on. Space works as both hands. -->
	<div
		class={[
			'grid min-w-0 place-items-center rounded-box border-4',
			phase === 'holding'
				? 'border-error bg-error/20 text-error'
				: phase === 'ready'
					? 'border-success bg-success/20 text-success'
					: isDown(side)
						? 'border-primary bg-primary/20 text-primary'
						: 'border-base-content/40 bg-base-200',
			running && 'invisible'
		]}
		data-hand={side}
		data-down={isDown(side)}
		aria-hidden="true"
	>
		<!-- The drawing is a right hand. -->
		<HandIcon
			class={[
				'hand',
				side === 'left' && '-scale-x-100',
				phase !== 'holding' && phase !== 'ready' && !isDown(side) && 'opacity-60'
			]}
			strokeWidth={1.25}
		/>
	</div>
{/snippet}

<div class="two-hand-pad relative flex h-full flex-col gap-2" data-phase={phase}>
	<div class={['relative z-20 flex h-[30%] shrink-0 gap-2', active && 'invisible']}>
		{@render top?.()}
	</div>
	<!-- The middle has room for the buttons in it. -->
	<div class="grid min-h-0 flex-1 grid-cols-[1fr_minmax(14.5rem,1fr)_1fr] gap-2">
		{@render pad('left')}
		<div class="flex min-w-0 flex-col items-center justify-center gap-1.5">
			<div
				class={[
					'digits w-full text-center',
					// The time alone, as large as it can be.
					running ? 'absolute inset-0 grid place-items-center' : 'relative',
					celebrating && 'pop'
				]}
			>
				<span
					class={[
						'time font-mono leading-none font-bold whitespace-nowrap tabular-nums',
						running && 'large',
						phase === 'holding' && 'text-error',
						phase === 'ready' && 'text-success',
						phase === 'inspecting' && 'text-warning',
						pbText && 'text-success',
						!pbText && sessionText && 'text-info'
					]}
					style:--chars={Math.max(4, display.length)}
					data-testid="time"
				>
					{display}
				</span>
				{#if celebrating}<PbBurst />{/if}
			</div>
			<!-- Two lines at most, and always their height: nothing moves. -->
			<div class="relative grid h-10 w-full shrink-0 place-items-center">
				<span
					class={[
						'text-center text-sm text-balance text-base-content/70',
						running && 'invisible',
						(pbText || sessionText) && 'opacity-0'
					]}
					data-testid="phase-label"
				>
					{label}
				</span>
				{#if pbText || sessionText}
					<span
						class="pointer-events-none absolute inset-0 flex flex-wrap content-center justify-center gap-1 whitespace-nowrap"
						data-testid="records"
					>
						{#if pbText}<span class="badge badge-sm badge-success">PB {pbText}</span>{/if}
						{#if sessionText}
							<span class="badge badge-soft badge-sm text-info badge-info">
								Session best {sessionText}
							</span>
						{/if}
					</span>
				{/if}
			</div>
			<div class="relative w-full">
				<div class={[active && 'invisible']}>{@render children?.()}</div>
				<!-- Once the time is up, the "+2" says it all. -->
				{#if warning && clock.secondsLeft > 0}
					<span
						class="absolute top-0 left-1/2 badge -translate-x-1/2 badge-lg badge-warning"
						data-testid="warning"
					>
						{warning}
					</span>
				{/if}
			</div>
		</div>
		{@render pad('right')}
	</div>
</div>
<p class="sr-only" aria-live="polite" data-testid="announce">
	{clock.announce}
	<!-- Its own element, so that only this is read when it follows the time. -->
	{#if clock.announceRecords}<span>{clock.announceRecords}</span>{/if}
</p>

<style>
	/* Sizes come from the pad and not from the screen, which may be upright (see app.css). */
	.two-hand-pad {
		container-type: size;
	}
	.digits {
		container-type: inline-size;
	}
	/* A digit in the mono font is 0.6em wide: long results shrink to fit. */
	.time {
		font-size: min(20cqh, calc(100cqw / (var(--chars) * 0.62)));
	}
	.time.large {
		font-size: min(50cqh, calc(100cqw / (var(--chars) * 0.62)));
	}
	.two-hand-pad :global(.hand) {
		width: min(60%, 9rem);
		height: auto;
		max-height: 80%;
	}
	.pop {
		animation: pop 350ms ease-out;
	}
	@keyframes pop {
		40% {
			transform: scale(1.08);
		}
	}
</style>
