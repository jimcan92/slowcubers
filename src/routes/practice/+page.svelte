<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { changeChoice, pickedOf, readChoice, withPicked } from '#lib/algs/practice-choice.ts';
	import { ALG_SETS, findCase, findSet, type AlgCase } from '#lib/algs/sets.ts';
	import CaseDialog from '#lib/components/algs/CaseDialog.svelte';
	import CaseImage from '#lib/components/algs/CaseImage.svelte';
	import CasePicker from '#lib/components/algs/CasePicker.svelte';
	import { trail } from '#lib/components/page-bar.ts';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import DeleteSolveDialog from '#lib/components/timer/DeleteSolveDialog.svelte';
	import LastSolveActions from '#lib/components/timer/LastSolveActions.svelte';
	import Moves from '#lib/components/timer/Moves.svelte';
	import ScrambleBox from '#lib/components/timer/ScrambleBox.svelte';
	import TimerPad from '#lib/components/timer/TimerPad.svelte';
	import type { PracticeSolve } from '#lib/algs/practice-db.ts';
	import { PracticeCases } from '#lib/states/practice-cases.svelte.ts';
	import { practice } from '#lib/states/practice.svelte.ts';
	import { timer, type Size } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import type { Penalty, Phase, SolveResult } from '#lib/timer/machine.ts';
	import { averageOf, best, formatResult, formatSolve, mean, resultOf } from '#lib/timer/stats.ts';
	import { BackGuard } from '#lib/utils/back-guard.ts';

	/** A phone on its side, as on the timer page. Matches the CSS in TimerPad. */
	const sideways = new MediaQuery(
		'(min-width: 560px) and (max-width: 1023px) and (max-height: 500px)'
	);
	/** Little height: the rows around the timer get lower, so it keeps its room. */
	const low = new MediaQuery('(max-width: 1023px) and (max-height: 620px)');
	const compact = $derived(low.current && !sideways.current);
	const touch = matchMedia('(pointer: coarse)').matches;

	let choice = $state.raw(readChoice());
	/** `?case=`: only this one, whatever is picked. */
	const single = $derived(findCase(page.url.searchParams.get('case') ?? ''));
	const linked = $derived(findSet(single?.set ?? page.url.searchParams.get('set') ?? ''));
	const set = $derived(linked ?? findSet(choice.set)!);
	const picked = $derived(pickedOf(choice, set));
	const practised = $derived(single ? [single.id] : picked);

	const cases = new PracticeCases();
	$effect.pre(() => {
		const ids = practised;
		untrack(() => cases.pick(ids));
	});

	// The page opens with this set next time.
	$effect(() => {
		if (single || choice.set === set.id) return;
		choice = changeChoice(choice, (c) => ({ ...c, set: set.id }));
	});

	const results = $derived(
		practice.solves.filter((s) => practised.includes(s.caseId)).map(resultOf)
	);
	const stats = $derived([
		['Count', String(results.length)],
		['Best', formatResult(best(results))],
		['Mean', formatResult(mean(results))],
		['Ao5', formatResult(averageOf(results, 5))]
	]);

	const current = $derived(findCase(cases.caseId ?? ''));
	/** The scramble whose case is shown, so the next one starts hidden again. */
	let revealedFor = $state('');
	const revealed = $derived(!!cases.scramble && revealedFor === cases.scramble);

	/** The solve just done. It has an id once it is saved. */
	let last = $state.raw<{ case: AlgCase; result: SolveResult; id?: string }>();
	/** Read live, so a penalty shows at once. Undefined while saving and when deleted. */
	const saved = $derived(last?.id ? practice.solves.find((s) => s.id === last?.id) : undefined);
	const lastShown = $derived(last?.case.set === set.id && (saved || !last.id) ? last : undefined);

	let picking = $state(false);
	let zoomed = $state(false);
	let opened = $state.raw<AlgCase>();

	let pad = $state<TimerPad>();
	let phase = $state<Phase>('idle');
	/** What is being solved, from the hold on: going back in the browser may change the pick. */
	let solving = $state.raw({ caseId: '', scramble: '' });

	const guard = new BackGuard(
		() => touch,
		() => pad?.back()
	);

	function onphase(p: Phase) {
		phase = p;
		guard.onphase(p);
		ui.focus = p === 'holding' || p === 'ready' || p === 'running';
		if (p === 'holding') solving = { caseId: cases.caseId!, scramble: cases.scramble };
		if (p === 'running') cases.prepare();
	}

	// The scramble went away under the finger: there is nothing to solve any more.
	$effect(() => {
		if ((phase === 'holding' || phase === 'ready') && cases.scramble !== solving.scramble) {
			untrack(() => pad?.cancel());
		}
	});

	async function onsolve(result: SolveResult) {
		const { caseId, scramble } = solving;
		const done = { case: findCase(caseId)!, result };
		last = done;
		void cases.next();
		try {
			const { id } = await practice.add(caseId, result, scramble);
			if (last === done) last = { ...done, id };
		} catch {
			toasts.show('Could not save the solve in this browser.', { kind: 'error' });
		}
	}

	const notSaved = () =>
		toasts.show('Could not save the change in this browser.', { kind: 'error' });

	const setPenalty = (id: string, p: Penalty) => practice.setPenalty(id, p).catch(notSaved);

	function askRemove(solve: PracticeSolve) {
		ui.deleting = {
			open: true,
			text: `${formatSolve('333', solve)} will be removed from your practice times.`,
			run: () => void remove(solve.id)
		};
	}

	async function remove(id: string) {
		try {
			const undo = await practice.remove(id);
			toasts.show('Solve deleted', {
				action: { label: 'Undo', run: () => void undo().catch(notSaved) },
				ms: 6000
			});
		} catch {
			notSaved();
		}
	}

	function openSet(id: string) {
		// Without a set in its address the page shows the last one used, so going back to that entry
		// would change nothing: take its place.
		const replace = !linked;
		if (replace) trail.replace();
		return goto(resolve(`/practice?set=${id}`), { reset: false, replace });
	}

	function pickCases(ids: string[]) {
		// This set stays open, whichever one another tab used last.
		const open = single ? undefined : { set: set.id };
		choice = changeChoice(choice, (c) => ({ ...withPicked(c, set, ids), ...open }));
		if (single) void openSet(set.id);
	}

	/** How large the digits are (as in TimerPad), for the height that the timer keeps at least. */
	const PAD: Record<Size, number> = { s: 0.75, m: 1, l: 1.25, xl: 1.5 };
	/** In rem: two to four lines on phones, two on desktop. It gives way when there is less room. */
	const SCRAMBLE: Record<Size, [phone: number, desktop: number]> = {
		s: [5, 5],
		m: [6, 5.8],
		l: [9.5, 7],
		xl: [11, 8.2]
	};

	/** The last input was a mouse or touch, not the keyboard. */
	let pointer = false;

	/** After a mouse or touch, give Space back to the timer instead of the clicked control. */
	function releaseFocus(e: Event) {
		const el = e.target as HTMLElement | null;
		if (e.type === 'change' ? pointer && el?.tagName === 'SELECT' : (e as MouseEvent).detail > 0) {
			(document.activeElement as HTMLElement | null)?.blur();
		}
	}

	/** The shortcut that the menu of ScrambleBox names. */
	function onkeydown(e: KeyboardEvent) {
		pointer = false;
		if (e.code !== 'KeyN' || !e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
		if (ui.focus || cases.loading || document.querySelector('dialog[open]')) return;
		e.preventDefault();
		void cases.next();
	}

	onMount(() => {
		practice
			.init()
			.catch(() => toasts.show('Could not open your practice times.', { kind: 'error' }));
		return () => {
			cases.stop();
			ui.focus = false;
		};
	});
</script>

<svelte:head><title>Practice · SlowCubers</title></svelte:head>

<svelte:window
	{onkeydown}
	onpopstate={guard.onpopstate}
	onpointerup={guard.onpointerup}
	onpointercancel={guard.onpointercancel}
	onpointerdowncapture={() => {
		pointer = true;
		guard.onpointerdown();
	}}
	onclickcapture={(e) => (e.target as HTMLElement).closest('button, a, summary') && releaseFocus(e)}
	onchange={releaseFocus}
/>

{#snippet controls()}
	<div class={['flex shrink-0 items-center gap-2', ui.focus && 'invisible']}>
		<PageTitle class="mr-2" />
		<select
			class="select min-w-0 flex-1 lg:w-44 lg:flex-none"
			aria-label="Set"
			value={set.id}
			onchange={(e) => openSet(e.currentTarget.value)}
		>
			{#each ALG_SETS as s (s.id)}
				<option value={s.id}>{s.label}</option>
			{/each}
		</select>
		<button
			type="button"
			class="btn btn-soft shrink-0"
			aria-haspopup="dialog"
			title="Pick cases"
			onclick={() => (picking = true)}
		>
			{single ? `Only ${single.name}` : `${picked.length} of ${set.cases.length} cases`}
		</button>
	</div>
{/snippet}

{#snippet summary(c: AlgCase, label: string, time = '')}
	<button
		type="button"
		class="flex h-full w-full cursor-pointer items-center gap-2 rounded-field text-left hover:bg-base-200"
		aria-haspopup="dialog"
		onclick={() => (opened = c)}
	>
		<!-- Its name follows as text. -->
		<span aria-hidden="true">
			<CaseImage case={c} class={compact ? 'size-12' : 'size-14 lg:size-20'} />
		</span>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-sm font-semibold">{label}</span>
			{#if time}
				<span class="block font-mono text-xs font-semibold tabular-nums lg:text-sm">{time}</span>
			{/if}
			<span
				class={[
					'font-mono text-xs lg:text-sm',
					['line-clamp-1', 'line-clamp-2', 'line-clamp-3'][(time ? 0 : 1) + (compact ? 0 : 1)]
				]}
			>
				<Moves scramble={c.algs[0]} />
			</span>
		</span>
	</button>
{/snippet}

<section
	class={[
		'flex min-h-0 flex-1 px-3 lg:gap-3 lg:p-4',
		compact ? 'gap-1 py-1' : 'gap-2 py-2',
		!sideways.current && 'flex-col'
	]}
	aria-label="Practice"
>
	<div class={sideways.current ? 'flex min-w-0 flex-1 flex-col gap-2' : 'contents'}>
		{#if !sideways.current}{@render controls()}{/if}
		<!-- No scramble changes this height, so the digits stay put. -->
		<div
			class={['scramble-room flex min-h-0', ui.focus && 'invisible']}
			style:--phone="{SCRAMBLE[timer.settings.scrambleSize][0]}rem"
			style:--desktop="{SCRAMBLE[timer.settings.scrambleSize][1]}rem"
		>
			<!-- The drawing would give the case away. -->
			<ScrambleBox
				bind:zoomed
				eventId="333"
				scramble={cases.scramble}
				loading={cases.loading}
				size={timer.settings.scrambleSize}
				drawing={false}
				fill
				onnext={() => cases.next()}
			/>
		</div>
		<div class="pad-room flex flex-col" style:--factor={PAD[timer.settings.timerSize]}>
			<TimerPad
				bind:this={pad}
				inspection={false}
				disabled={!cases.scramble}
				sound={timer.settings.sound}
				hideTime={timer.settings.hideTime}
				holdMs={timer.settings.holdMs}
				size={timer.settings.timerSize}
				{touch}
				stoppedText={saved && formatSolve('333', saved)}
				{onphase}
				{onsolve}
			/>
		</div>
	</div>
	<div class={sideways.current ? 'flex w-72 shrink-0 flex-col gap-2 overflow-y-auto' : 'contents'}>
		{#if sideways.current}{@render controls()}{/if}
		<!-- The rows below keep their height whatever they show, so the digits stay put. -->
		<div
			class={[
				'flex shrink-0 items-center gap-2 lg:mx-auto lg:h-24 lg:w-full lg:max-w-2xl',
				compact ? 'h-14' : 'h-18',
				ui.focus && 'invisible'
			]}
		>
			<div class="h-full min-w-0 flex-1" data-testid="case">
				{#if revealed && current}
					{@render summary(current, current.name)}
				{:else if lastShown}
					{@render summary(
						lastShown.case,
						`Last: ${lastShown.case.name}`,
						formatSolve('333', saved ?? lastShown.result)
					)}
				{:else}
					<p class="flex h-full items-center text-xs text-base-content/70 sm:text-sm">
						Scramble with your last-layer colour on top.
						{set.id === 'f2l' ? 'Solve the pair in the front right slot.' : ''}
					</p>
				{/if}
			</div>
			<button
				type="button"
				class="btn shrink-0 btn-soft"
				disabled={!cases.scramble}
				onclick={() => (revealedFor = revealed ? '' : cases.scramble)}
			>
				{revealed ? 'Hide case' : 'Show case'}
			</button>
		</div>
		<div class={['min-h-10 shrink-0', ui.focus && 'invisible']}>
			{#if lastShown && saved}
				<LastSolveActions
					solve={saved}
					onpenalty={(p) => setPenalty(saved.id, p)}
					ondelete={() => askRemove(saved)}
				/>
			{/if}
		</div>
		<dl
			class={[
				'grid shrink-0 grid-cols-4 gap-2 text-center lg:mx-auto lg:w-full lg:max-w-2xl',
				// On the very lowest screens the timer needs their room.
				compact && '[@media(max-height:520px)]:hidden',
				ui.focus && 'invisible'
			]}
			data-testid="practice-stats"
		>
			{#each stats as [label, value] (label)}
				<div
					class={[
						'flex flex-col justify-center rounded-field bg-base-200 px-1',
						compact ? 'min-h-10' : 'min-h-14'
					]}
				>
					<dt class="text-xs text-base-content/70">{label}</dt>
					<!-- Times from a minute up get smaller, so they fit on a phone. -->
					<dd
						class={[
							'font-mono font-semibold tabular-nums',
							value.length > 7 ? 'text-xs' : value.length > 6 && 'text-sm'
						]}
					>
						{value}
					</dd>
				</div>
			{/each}
		</dl>
	</div>
</section>

<CasePicker bind:open={picking} {set} {picked} ondone={pickCases} />
<CaseDialog bind:case={opened} />
<DeleteSolveDialog />

<style>
	.scramble-room {
		flex: 0 1 var(--phone);
	}
	.pad-room {
		/* The size of the digits in TimerPad. */
		--base: 4.5rem;
		flex: 1 0 auto;
		/* The font is 1.32em high, more than its line, and takes taps there too. With the label below. */
		height: calc(var(--base) * var(--factor) * 1.32 + 1.65rem);
	}
	@media (min-width: 640px) {
		.pad-room {
			--base: 6.5rem;
		}
	}
	@media (min-width: 1024px) {
		.scramble-room {
			flex-basis: var(--desktop);
		}
		.pad-room {
			--base: 9.5rem;
		}
	}
	/* A phone on its side: TimerPad has its own size there, and never less than its text. */
	@media (min-width: 560px) and (max-width: 1023px) and (max-height: 500px) {
		.scramble-room {
			flex-basis: 30dvh;
		}
		.pad-room {
			flex: 1 1 0;
			height: auto;
		}
	}
</style>
