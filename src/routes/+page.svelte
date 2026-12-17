<script lang="ts">
	import { onMount } from 'svelte';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { toasts } from '#lib/states/toast.svelte.ts';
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

	const eventLabel = $derived(EVENTS.find((e) => e.id === event)?.label ?? event);
	const solves = $derived(session.forEvent(event).slice().reverse());
	const summary = $derived(session.summary(event));
	const stats = $derived([
		{ label: 'Solves', value: String(summary.count) },
		{ label: 'PB single', value: formatResult(summary.pb) },
		{ label: 'Ao5', value: formatResult(summary.ao5) },
		{ label: 'Best Ao5', value: formatResult(summary.bestAo5) },
		{ label: 'Ao12', value: formatResult(summary.ao12) },
		{ label: 'Best Ao12', value: formatResult(summary.bestAo12) }
	]);

	async function nextScramble() {
		scrambling = true;
		try {
			randomScrambleForEvent ??= (await import('cubing/scramble')).randomScrambleForEvent;
			scramble = (await randomScrambleForEvent(event)).toString();
		} catch {
			scramble = '';
			toasts.show('Could not generate a scramble. Try again.', { kind: 'error' });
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
		if (e.repeat) return;
		const target = e.target as HTMLElement;
		if (
			phase !== 'running' &&
			target.closest('input, select, textarea, button, [role="button"], dialog')
		)
			return;
		if (phase === 'running' || e.code === 'Space') {
			e.preventDefault();
			press();
		}
	}

	function onKeyup(e: KeyboardEvent) {
		if (e.code === 'Space') release();
	}

	function togglePenalty(s: Solve, penalty: '+2' | 'dnf') {
		session.setPenalty(s.id, s.penalty === penalty ? 'none' : penalty);
	}

	function changeEvent() {
		phase = 'idle';
		elapsed = 0;
		nextScramble();
	}

	function displayResult(s: Solve) {
		const text = formatResult(resultOf(s));
		return s.penalty === '+2' ? `${text}+` : text;
	}

	function removeSolve(s: Solve) {
		session.remove(s.id);
		toasts.show('Solve deleted', { action: { label: 'Undo', run: () => session.restore(s) } });
	}

	function clearSession() {
		const count = solves.length;
		session.clear(event);
		toasts.show(`Cleared ${count} ${eventLabel} solve${count === 1 ? '' : 's'}`, {
			kind: 'success'
		});
	}

	onMount(() => {
		nextScramble();
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(holdTimer);
		};
	});
</script>

<svelte:head><title>Timer · SlowCubers</title></svelte:head>

<h1 class="sr-only">Timer</h1>
<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} />

<div class="grid gap-6 lg:grid-cols-[1fr_20rem]">
	<section class="flex flex-col gap-4">
		<div class="flex items-center gap-2">
			<select class="select w-36" aria-label="Event" bind:value={event} onchange={changeEvent}>
				{#each EVENTS as e (e.id)}
					<option value={e.id}>{e.label}</option>
				{/each}
			</select>
			<button
				class="btn btn-outline"
				onclick={nextScramble}
				disabled={scrambling}
				aria-label="New scramble"
			>
				<RefreshCwIcon class={['size-4', scrambling && 'animate-spin']} />
				<span class="hidden sm:inline">New scramble</span>
			</button>
		</div>

		<div class="card border border-base-300 bg-base-100">
			<div class="card-body">
				<p class="scramble min-h-14 font-mono text-lg leading-relaxed break-words sm:text-xl">
					{scramble || (scrambling ? 'Generating scramble…' : '')}
				</p>
			</div>
		</div>

		<!-- A custom press pad: daisyUI has no hold-to-start timer surface. -->
		<button
			type="button"
			class="flex h-56 w-full touch-none flex-col items-center justify-center gap-3 rounded-box border border-base-300 bg-base-200 select-none sm:h-72"
			onpointerdown={(e) => {
				e.preventDefault();
				press();
			}}
			onpointerup={release}
			onpointercancel={release}
		>
			<span
				class={[
					'font-mono text-6xl font-bold tabular-nums transition-colors sm:text-8xl',
					phase === 'holding' && 'text-error',
					phase === 'ready' && 'text-success'
				]}
			>
				{formatResult(Math.round(elapsed))}
			</span>
			<span class="text-sm text-base-content/60">
				{#if phase === 'running'}Press any key or tap to stop
				{:else if phase === 'ready'}Release to start
				{:else}Hold <kbd class="kbd kbd-sm">Space</kbd> (or press here) until it turns green, then release{/if}
			</span>
		</button>
	</section>

	<aside class="flex flex-col gap-4">
		<div class="card border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<h2 class="card-title text-base">{eventLabel} stats</h2>
				<dl class="stats-grid grid grid-cols-2 gap-3 text-sm">
					{#each stats as s (s.label)}
						<div>
							<dt class="text-base-content/60">{s.label}</dt>
							<dd class="font-mono text-lg">{s.value}</dd>
						</div>
					{/each}
				</dl>
			</div>
		</div>

		<div class="card border border-base-300 bg-base-100">
			<div class="card-body gap-3 p-4">
				<div class="flex items-start justify-between gap-2">
					<div>
						<h2 class="card-title text-base">Session</h2>
						<p class="text-sm text-base-content/60">Saved in this browser until accounts launch.</p>
					</div>
					{#if solves.length}
						<button class="btn btn-ghost btn-sm" onclick={() => (confirmClear = true)}>
							<Trash2Icon class="size-4" />Clear
						</button>
					{/if}
				</div>
				{#if solves.length === 0}
					<EmptyState
						icon={TimerIcon}
						title="No solves yet"
						body="Your {eventLabel} times will show up here."
					/>
				{:else}
					<div class="max-h-96 overflow-y-auto">
						<table class="table table-sm">
							<tbody>
								{#each solves as s, i (s.id)}
									<tr class="hover:bg-base-200">
										<td class="w-8 text-right text-base-content/50">{solves.length - i}</td>
										<td class="font-mono" title={s.scramble}>{displayResult(s)}</td>
										<td>
											<div class="flex items-center justify-end gap-1">
												<div class="join" role="group" aria-label="Penalty">
													<button
														class={['btn join-item btn-xs', s.penalty === '+2' && 'btn-warning']}
														aria-pressed={s.penalty === '+2'}
														onclick={() => togglePenalty(s, '+2')}
													>
														+2
													</button>
													<button
														class={['btn join-item btn-xs', s.penalty === 'dnf' && 'btn-error']}
														aria-pressed={s.penalty === 'dnf'}
														onclick={() => togglePenalty(s, 'dnf')}
													>
														DNF
													</button>
												</div>
												<button
													class="btn btn-ghost btn-square btn-xs"
													onclick={() => removeSolve(s)}
													aria-label="Delete solve"
												>
													<XIcon class="size-4" />
												</button>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		</div>
	</aside>
</div>

<ConfirmDialog
	bind:open={confirmClear}
	title="Clear {solves.length} {eventLabel} solves?"
	message="This deletes every {eventLabel} solve in this browser. It can't be undone."
	confirmLabel="Clear solves"
	onconfirm={clearSession}
/>
