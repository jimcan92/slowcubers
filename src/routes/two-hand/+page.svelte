<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ListIcon from '@lucide/svelte/icons/list';
	import XIcon from '@lucide/svelte/icons/x';
	import Modal from '#lib/components/Modal.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { goBack } from '#lib/components/page-bar.ts';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import LastSolveActions from '#lib/components/timer/LastSolveActions.svelte';
	import ScrambleBox from '#lib/components/timer/ScrambleBox.svelte';
	import SessionPanel from '#lib/components/timer/SessionPanel.svelte';
	import TimerDialogs from '#lib/components/timer/TimerDialogs.svelte';
	import TwoHandPad from '#lib/components/timer/TwoHandPad.svelte';
	import { askDeleteSolve } from '#lib/states/solve-actions.ts';
	import { Solving } from '#lib/states/solving.svelte.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { isManualEvent, usesInspection } from '#lib/timer/events.ts';
	import type { Phase } from '#lib/timer/machine.ts';
	import { formatFor, newestMark } from '#lib/timer/stats.ts';
	import { BackGuard } from '#lib/utils/back-guard.ts';
	import { goSideways } from '#lib/utils/sideways.ts';

	const solving = new Solving();
	const manual = $derived(isManualEvent(timer.eventId));
	let pad = $state<TwoHandPad>();
	let close = $state<HTMLAnchorElement>();
	/** The dialog with the session, its averages and solves. */
	let session = $state(false);

	/** Undo is in a toast, which an open dialog covers. */
	const undo = $derived(toasts.items.findLast((t) => t.action)?.id);
	$effect(() => {
		if (undo !== undefined) session = false;
	});

	const guard = new BackGuard(
		() => true,
		() => pad?.back()
	);

	function onphase(p: Phase) {
		guard.onphase(p);
		solving.onphase(p);
	}

	/** In full screen, going back on Android only ends that: do here what it should have done. */
	function onfullscreenchange() {
		if (document.fullscreenElement || document.visibilityState !== 'visible') return;
		// The last one opened comes last in the page.
		const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
		if (ui.focus) pad?.back();
		else if (dialog) dialog.close();
		else close?.click();
	}

	onMount(() => {
		timer.init().catch(() => toasts.show('Could not open saved solves.', { kind: 'error' }));
		// The tap that opened the page has asked already. Without one, the installed app may still turn.
		// The layout ends it, as it sees every way out.
		void goSideways();
		return () => {
			ui.solve = undefined;
			ui.average = undefined;
			ui.focus = false;
		};
	});
</script>

<svelte:head><title>Two-hand timer · SlowCubers</title></svelte:head>

<svelte:window
	onkeydown={(e) => solving.shortcut(e)}
	onpopstate={guard.onpopstate}
	onpointerup={guard.onpointerup}
	onpointercancel={guard.onpointercancel}
	onpointerdowncapture={guard.onpointerdown}
/>
<svelte:document {onfullscreenchange} />

{#snippet event()}
	<EventPicker value={timer.eventId} onchange={(id) => timer.selectEvent(id)} />
{/snippet}

{#snippet average(label: string, key: 'ao5' | 'ao12')}
	{@const record = newestMark(timer.stats, timer.pbs, key)}
	<div class="flex items-baseline gap-1.5">
		<dt class="text-xs text-base-content/70">{label}</dt>
		<dd
			class={[
				'font-mono text-sm font-semibold tabular-nums',
				record === 'pb' && 'pb-best',
				record === 'session' && 'session-best'
			]}
		>
			{formatFor(timer.eventId, timer.stats[key].current)}
			{#if record}
				<span class="sr-only">{record === 'pb' ? 'new PB' : 'new session best'}</span>
			{/if}
		</dd>
	</div>
{/snippet}

<!-- The whole screen, always on its side: see app.css. -->
<div
	class="two-hand fixed inset-0 z-30 touch-none bg-base-100 select-none"
	role="presentation"
	oncontextmenu={(e) => e.preventDefault()}
>
	<h1 class="sr-only">Two-hand timer</h1>
	{#if manual}
		<div class="flex h-full flex-col items-center justify-center gap-4 text-center">
			<p class="text-balance">
				Fewest moves has no time to measure, so the two-hand timer does not work for it.
			</p>
			{@render event()}
			<a
				bind:this={close}
				href={resolve('/')}
				class="btn btn-primary"
				data-sveltekit-replacestate
				onclick={goBack}
			>
				Back to the timer
			</a>
		</div>
	{:else}
		<TwoHandPad
			bind:this={pad}
			inspection={usesInspection(timer.eventId, timer.settings.inspection)}
			disabled={!timer.loaded || !solving.scramble}
			sound={timer.settings.sound}
			hideTime={timer.settings.hideTime}
			holdMs={timer.settings.holdMs}
			stoppedText={solving.stoppedText}
			records={solving.records}
			{onphase}
			onsolve={(r) => solving.save(r)}
		>
			{#snippet top()}
				{@render event()}
				<ScrambleBox
					eventId={timer.eventId}
					scramble={solving.scramble}
					loading={solving.loading}
					size={timer.settings.scrambleSize}
					fill
					hasPrevious={solving.hasPrevious}
					onnext={solving.skip}
					onprevious={solving.previous}
				/>
				<button
					type="button"
					class="btn btn-square btn-ghost"
					aria-label="Session and solves"
					title="Session and solves"
					aria-haspopup="dialog"
					disabled={!timer.loaded}
					onclick={() => (session = true)}
				>
					<ListIcon class="size-5" aria-hidden="true" />
				</button>
				<a
					bind:this={close}
					href={resolve('/')}
					class="btn btn-square btn-ghost"
					aria-label="Close two-hand timer"
					data-sveltekit-replacestate
					onclick={goBack}
				>
					<XIcon class="size-5" aria-hidden="true" />
				</a>
			{/snippet}
			{#if timer.loaded}
				<!-- The row keeps its height without a solve, so the time stays put after the first one. -->
				<div class="min-h-10">
					{#if timer.last}
						<LastSolveActions
							solve={timer.last}
							onpenalty={(p) => timer.setPenalty(timer.last!.clientId, p)}
							ondelete={() => askDeleteSolve(timer.last!)}
						/>
					{/if}
				</div>
				<dl class="mt-1.5 flex justify-center gap-4 whitespace-nowrap">
					{@render average('Ao5', 'ao5')}
					{@render average('Ao12', 'ao12')}
				</dl>
			{:else}
				<Skeleton rows={1} label="Loading timer" />
			{/if}
		</TwoHandPad>
	{/if}
</div>

<!-- Not in the page above, where nothing scrolls by touch. -->
<Modal bind:open={session} title="Session" wide>
	<div class="session">
		<SessionPanel scroll beside />
	</div>
</Modal>
<TimerDialogs />

<style>
	/* What the dialog has left below its title, so that only the columns scroll. */
	.session {
		height: min(26rem, calc(88dvh - 5.25rem - env(safe-area-inset-bottom)));
	}
	/* Turned with the page, by the same rule as in app.css. */
	@media (orientation: portrait) {
		.session {
			height: min(26rem, calc(88dvw - 5.25rem));
		}
	}
</style>
