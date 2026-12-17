<script lang="ts">
	import { onMount } from 'svelte';
	import { RefreshCw, Trash2, X } from '@lucide/svelte';
	import { EVENTS, type EventId } from '#lib/timer/events.ts';
	import { session } from '#lib/timer/session.svelte.ts';
	import { formatResult, resultOf, type Solve } from '#lib/timer/stats.ts';

	type Phase = 'idle' | 'holding' | 'ready' | 'running' | 'stopped';
	const HOLD_MS = 300;

	let event = $state<EventId>('333');
	let scramble = $state('');
	let scrambling = $state(false);
	let phase = $state<Phase>('idle');
	let elapsed = $state(0);
	let confirmClear = $state(false);

	let startedAt = 0;
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let frame = 0;
	let randomScrambleForEvent: ((e: string) => Promise<{ toString(): string }>) | undefined;

	const solves = $derived(session.forEvent(event).slice().reverse());
	const summary = $derived(session.summary(event));

	async function nextScramble() {
		scrambling = true;
		try {
			randomScrambleForEvent ??= (await import('cubing/scramble')).randomScrambleForEvent;
			scramble = (await randomScrambleForEvent(event)).toString();
		} catch {
			scramble = 'Could not generate a scramble. Tap refresh to try again.';
		} finally {
			scrambling = false;
		}
	}

	function tick() {
		elapsed = performance.now() - startedAt;
		frame = requestAnimationFrame(tick);
	}

	function press() {
		if (phase === 'running') {
			cancelAnimationFrame(frame);
			elapsed = performance.now() - startedAt;
			phase = 'stopped';
			session.add({ event, scramble, ms: Math.round(elapsed), penalty: 'none' });
			nextScramble();
			return;
		}
		if (phase === 'idle' || phase === 'stopped') {
			phase = 'holding';
			holdTimer = setTimeout(() => (phase = 'ready'), HOLD_MS);
		}
	}

	function release() {
		clearTimeout(holdTimer);
		if (phase === 'ready') {
			startedAt = performance.now();
			elapsed = 0;
			phase = 'running';
			frame = requestAnimationFrame(tick);
		} else if (phase === 'holding') {
			phase = 'idle';
		}
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.repeat || (e.target as HTMLElement).closest('input, select, textarea, button')) return;
		if (phase === 'running' || e.code === 'Space') {
			e.preventDefault();
			press();
		}
	}

	function onKeyup(e: KeyboardEvent) {
		if (e.code === 'Space') release();
	}

	function changeEvent() {
		phase = 'idle';
		elapsed = 0;
		nextScramble();
	}

	function penaltyLabel(s: Solve) {
		return s.penalty === '+2' ? `${formatResult(resultOf(s))}+` : formatResult(resultOf(s));
	}

	onMount(() => {
		nextScramble();
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(holdTimer);
		};
	});

	const timeColor = $derived(
		phase === 'holding'
			? 'text-red-500'
			: phase === 'ready'
				? 'text-green-500'
				: 'text-zinc-900 dark:text-zinc-100'
	);
</script>

<svelte:head><title>Timer · SlowCubers</title></svelte:head>
<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} />

<div class="grid gap-6 lg:grid-cols-[1fr_18rem]">
	<section class="space-y-4">
		<div class="flex items-center gap-2">
			<label class="sr-only" for="event">Event</label>
			<select id="event" class="input w-auto" bind:value={event} onchange={changeEvent}>
				{#each EVENTS as e (e.id)}
					<option value={e.id}>{e.label}</option>
				{/each}
			</select>
			<button class="btn-secondary" onclick={nextScramble} disabled={scrambling} title="New scramble">
				<RefreshCw class={['size-4', scrambling && 'animate-spin']} />
				<span class="hidden sm:inline">New scramble</span>
			</button>
		</div>

		<p class="card min-h-16 p-4 font-mono text-lg leading-relaxed break-words sm:text-xl">
			{scrambling && !scramble ? 'Generating scramble…' : scramble}
		</p>

		<button
			type="button"
			class="card flex h-56 w-full touch-none flex-col items-center justify-center select-none sm:h-72"
			onpointerdown={(e) => {
				e.preventDefault();
				press();
			}}
			onpointerup={release}
			onpointercancel={release}
			aria-label="Timer: hold space or press here, release to start, press again to stop"
		>
			<span class={['font-mono text-6xl font-bold tabular-nums sm:text-8xl', timeColor]}>
				{formatResult(phase === 'idle' && elapsed === 0 ? 0 : Math.round(elapsed))}
			</span>
			<span class="muted mt-3 text-sm">
				{#if phase === 'running'}Press any key or tap to stop
				{:else if phase === 'ready'}Release to start
				{:else}Hold space (or press here) until green, then release{/if}
			</span>
		</button>
	</section>

	<aside class="space-y-4">
		<div class="card grid grid-cols-2 gap-3 p-4 text-sm">
			<div><div class="muted">Solves</div><div class="font-mono text-lg">{summary.count}</div></div>
			<div><div class="muted">PB single</div><div class="font-mono text-lg">{formatResult(summary.pb)}</div></div>
			<div><div class="muted">Ao5</div><div class="font-mono text-lg">{formatResult(summary.ao5)}</div></div>
			<div><div class="muted">Best Ao5</div><div class="font-mono text-lg">{formatResult(summary.bestAo5)}</div></div>
			<div><div class="muted">Ao12</div><div class="font-mono text-lg">{formatResult(summary.ao12)}</div></div>
			<div><div class="muted">Best Ao12</div><div class="font-mono text-lg">{formatResult(summary.bestAo12)}</div></div>
		</div>

		<div class="card p-2">
			<div class="flex items-center justify-between px-2 py-1">
				<h2 class="text-sm font-semibold">Session</h2>
				{#if solves.length}
					{#if confirmClear}
						<span class="flex items-center gap-1 text-xs">
							Clear all?
							<button class="btn px-2 py-1 text-xs text-red-600" onclick={() => { session.clear(event); confirmClear = false; }}>Yes</button>
							<button class="btn px-2 py-1 text-xs" onclick={() => (confirmClear = false)}>No</button>
						</span>
					{:else}
						<button class="btn-ghost px-2 py-1 text-xs" onclick={() => (confirmClear = true)}>
							<Trash2 class="size-3.5" /> Clear
						</button>
					{/if}
				{/if}
			</div>
			{#if solves.length === 0}
				<p class="muted px-2 py-4 text-sm">No solves yet. Times stay in this browser until accounts launch.</p>
			{:else}
				<ol class="max-h-96 overflow-y-auto text-sm">
					{#each solves as s, i (s.id)}
						<li class="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800">
							<span class="muted w-8 text-right">{solves.length - i}.</span>
							<span class="flex-1 font-mono" title={s.scramble}>{penaltyLabel(s)}</span>
							<button class={['badge', s.penalty === '+2' ? 'bg-amber-200 dark:bg-amber-800' : 'muted']} onclick={() => session.setPenalty(s.id, s.penalty === '+2' ? 'none' : '+2')}>+2</button>
							<button class={['badge', s.penalty === 'dnf' ? 'bg-red-200 dark:bg-red-800' : 'muted']} onclick={() => session.setPenalty(s.id, s.penalty === 'dnf' ? 'none' : 'dnf')}>DNF</button>
							<button class="muted hover:text-red-600" onclick={() => session.remove(s.id)} aria-label="Delete solve"><X class="size-4" /></button>
						</li>
					{/each}
				</ol>
			{/if}
		</div>
	</aside>
</div>
