<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import XIcon from '@lucide/svelte/icons/x';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Kbd } from '#lib/components/ui/kbd/index.js';
	import { cn } from '#lib/utils.ts';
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
			toast.error('Could not generate a scramble. Try again.');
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
		if (phase !== 'running' && target.closest('input, select, textarea, button, [role="combobox"], [role="menu"]')) return;
		if (phase === 'running' || e.code === 'Space') {
			e.preventDefault();
			press();
		}
	}

	function onKeyup(e: KeyboardEvent) {
		if (e.code === 'Space') release();
	}

	function changeEvent(value: string) {
		event = value as EventId;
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
		toast('Solve deleted', {
			action: { label: 'Undo', onClick: () => session.restore(s) }
		});
	}

	function clearSession() {
		const count = solves.length;
		session.clear(event);
		toast.success(`Cleared ${count} ${eventLabel} solve${count === 1 ? '' : 's'}`);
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
<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} />

<div class="grid gap-6 lg:grid-cols-[1fr_20rem]">
	<section class="flex flex-col gap-4">
		<div class="flex items-center gap-2">
			<Select.Root type="single" value={event} onValueChange={changeEvent}>
				<Select.Trigger class="w-36" aria-label="Event">{eventLabel}</Select.Trigger>
				<Select.Content>
					<Select.Group>
						{#each EVENTS as e (e.id)}
							<Select.Item value={e.id} label={e.label}>{e.label}</Select.Item>
						{/each}
					</Select.Group>
				</Select.Content>
			</Select.Root>
			<Button variant="outline" onclick={nextScramble} disabled={scrambling} aria-label="New scramble">
				<RefreshCwIcon data-icon="inline-start" class={cn(scrambling && 'animate-spin')} />
				<span class="hidden sm:inline">New scramble</span>
			</Button>
		</div>

		<Card.Root>
			<Card.Content>
				<p class="min-h-14 font-mono text-lg leading-relaxed break-words sm:text-xl">
					{scramble || (scrambling ? 'Generating scramble…' : '')}
				</p>
			</Card.Content>
		</Card.Root>

		<!-- A custom press pad: no shadcn component covers a hold-to-start timer surface. -->
		<button
			type="button"
			class="flex h-56 w-full touch-none flex-col items-center justify-center gap-3 rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10 select-none sm:h-72"
			onpointerdown={(e) => {
				e.preventDefault();
				press();
			}}
			onpointerup={release}
			onpointercancel={release}
			aria-label="Timer: hold space or press here, release to start, press again to stop"
		>
			<span
				class={cn(
					'font-mono text-6xl font-bold tabular-nums transition-colors sm:text-8xl',
					phase === 'holding' && 'text-destructive',
					phase === 'ready' && 'text-primary'
				)}
			>
				{formatResult(Math.round(elapsed))}
			</span>
			<span class="text-sm text-muted-foreground">
				{#if phase === 'running'}Press any key or tap to stop
				{:else if phase === 'ready'}Release to start
				{:else}Hold <Kbd>Space</Kbd> (or press here) until it turns teal, then release{/if}
			</span>
		</button>
	</section>

	<aside class="flex flex-col gap-4">
		<Card.Root size="sm">
			<Card.Header>
				<Card.Title>{eventLabel} stats</Card.Title>
			</Card.Header>
			<Card.Content>
				<dl class="grid grid-cols-2 gap-3 text-sm">
					{#each stats as s (s.label)}
						<div>
							<dt class="text-muted-foreground">{s.label}</dt>
							<dd class="font-mono text-lg">{s.value}</dd>
						</div>
					{/each}
				</dl>
			</Card.Content>
		</Card.Root>

		<Card.Root size="sm">
			<Card.Header>
				<Card.Title>Session</Card.Title>
				<Card.Description>Saved in this browser until accounts launch.</Card.Description>
				{#if solves.length}
					<Card.Action>
						<AlertDialog.Root>
							<AlertDialog.Trigger>
								{#snippet child({ props })}
									<Button {...props} variant="ghost" size="sm">
										<Trash2Icon data-icon="inline-start" />Clear
									</Button>
								{/snippet}
							</AlertDialog.Trigger>
							<AlertDialog.Content>
								<AlertDialog.Header>
									<AlertDialog.Title>Clear {solves.length} {eventLabel} solves?</AlertDialog.Title>
									<AlertDialog.Description>
										This deletes every {eventLabel} solve in this browser. It can't be undone.
									</AlertDialog.Description>
								</AlertDialog.Header>
								<AlertDialog.Footer>
									<AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
									<AlertDialog.Action variant="destructive" onclick={clearSession}>Clear solves</AlertDialog.Action>
								</AlertDialog.Footer>
							</AlertDialog.Content>
						</AlertDialog.Root>
					</Card.Action>
				{/if}
			</Card.Header>
			<Card.Content>
				{#if solves.length === 0}
					<Empty.Root>
						<Empty.Header>
							<Empty.Media variant="icon"><TimerIcon /></Empty.Media>
							<Empty.Title>No solves yet</Empty.Title>
							<Empty.Description>Your {eventLabel} times will show up here.</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{:else}
					<div class="max-h-96 overflow-y-auto">
						<Table.Root>
							<Table.Body>
								{#each solves as s, i (s.id)}
									<Table.Row>
										<Table.Cell class="w-8 text-right text-muted-foreground">{solves.length - i}</Table.Cell>
										<Table.Cell class="font-mono" title={s.scramble}>{displayResult(s)}</Table.Cell>
										<Table.Cell class="text-right">
											<div class="flex items-center justify-end gap-1">
												<ToggleGroup.Root
													type="single"
													size="sm"
													value={s.penalty === 'none' ? '' : s.penalty}
													onValueChange={(v) => session.setPenalty(s.id, (v || 'none') as Solve['penalty'])}
													aria-label="Penalty"
												>
													<ToggleGroup.Item value="+2">+2</ToggleGroup.Item>
													<ToggleGroup.Item value="dnf">DNF</ToggleGroup.Item>
												</ToggleGroup.Root>
												<Button variant="ghost" size="icon-sm" onclick={() => removeSolve(s)} aria-label="Delete solve">
													<XIcon />
												</Button>
											</div>
										</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					</div>
				{/if}
			</Card.Content>
		</Card.Root>
	</aside>
</div>
