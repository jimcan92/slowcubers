<script lang="ts">
	import Undo2Icon from '@lucide/svelte/icons/undo-2';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import { getSolution } from '#lib/algs/case-scrambler.ts';
	import { applyAlg, invertMove, isSolved, parseAlg, SOLVED, type Move } from '#lib/algs/cube.ts';
	import Cube from '#lib/components/cube/Cube.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Moves from '#lib/components/timer/Moves.svelte';
	import type { CubeEngine, CubeStatus } from '#lib/cube3d/engine.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { getScramble } from '#lib/timer/scrambler.ts';

	/** White on top and green in front, as scrambles are made for. */
	const START = applyAlg(SOLVED, 'z2');

	let cube = $state.raw<CubeEngine>();
	let phase = $state<'loading' | 'ready' | 'lost' | 'failed'>('loading');
	let status = $state.raw<CubeStatus>();
	/** What played last. */
	let played = $state.raw<{ label: 'Scramble' | 'Solution'; moves: string }>();
	/** The turns by hand since then, for Undo. */
	let turns = $state.raw<Move[]>([]);
	/** The cube was scrambled, and only turned by hand since. */
	let scrambled = false;
	let message = $state('');
	let waiting = $state<'scramble' | 'solution'>();

	const solving = $derived(
		played?.label === 'Solution' && (status?.phase === 'playing' || status?.phase === 'paused')
			? status.phase
			: undefined
	);
	const nothingToSolve = $derived(isSolved(status?.state ?? START) && !status?.turning);

	function begin(next?: typeof played) {
		played = next;
		turns = [];
		scrambled = false;
		message = '';
	}

	function onchange(next: CubeStatus) {
		status = next;
		if (!scrambled || !turns.length || !isSolved(next.state)) return;
		scrambled = false;
		message = `Solved in ${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}.`;
	}

	function onturn(move: Move) {
		turns = [...turns, move];
		message = '';
		// It started from another position.
		if (played?.label === 'Solution') played = undefined;
	}

	function undo() {
		const last = turns.at(-1);
		if (!last) return;
		cube?.turn(invertMove(last));
		turns = turns.slice(0, -1);
		message = '';
	}

	function reset() {
		begin();
		cube?.show(START);
		cube?.look('front');
	}

	async function scramble() {
		waiting = 'scramble';
		try {
			const moves = await getScramble('333');
			if (!cube) return;
			begin({ label: 'Scramble', moves });
			cube.show(START);
			cube.play(parseAlg(moves), { fast: true, whole: true });
			scrambled = true;
		} catch {
			toasts.show('Could not make a scramble.', { kind: 'error' });
		} finally {
			waiting = undefined;
		}
	}

	async function solve() {
		if (solving === 'playing') return cube?.pause();
		if (solving === 'paused') return cube?.resume();
		if (!cube) return;
		cube.settle();
		const { state } = cube.status;
		if (isSolved(state)) return;
		waiting = 'solution';
		try {
			const moves = await getSolution(state);
			cube?.settle();
			// Turned in the meantime: these moves would not solve it any more.
			if (cube?.status.state !== state) return;
			begin({ label: 'Solution', moves });
			cube.play(parseAlg(moves));
		} catch {
			toasts.show('Could not find a solution.', { kind: 'error' });
		} finally {
			waiting = undefined;
		}
	}
</script>

<svelte:head><title>3D cube · SlowCubers</title></svelte:head>

<section class="flex min-h-0 flex-1 flex-col overflow-y-auto" aria-label="3D cube">
	<div class="room mx-auto w-full max-w-5xl p-3 lg:p-6">
		<PageTitle class="title" />
		<Cube
			label="3D cube"
			class="cube"
			bind:cube
			bind:phase
			onready={(engine) => engine.show(START)}
			{onchange}
			{onturn}
		>
			{#snippet fallback()}
				<p class="max-w-xs text-center text-sm text-white">
					{#if phase === 'failed'}
						This browser cannot show the 3D cube. It needs WebGL, which is off or missing here.
					{:else if phase === 'lost'}
						The browser stopped the 3D view. If it does not come back, reload the page.
					{:else}
						<span class="loading loading-spinner"></span>
						<span class="sr-only">Loading the cube</span>
					{/if}
				</p>
			{/snippet}
		</Cube>
		{#if phase !== 'failed'}
			<div
				class={['controls flex flex-col justify-center gap-2', phase !== 'ready' && 'invisible']}
			>
				<!-- The same height for all texts, so nothing below moves. -->
				<div class="grid min-h-12 place-content-center text-center text-sm">
					<p class="font-semibold" role="status">{message}</p>
					{#if played && !message}
						<p class="font-mono" data-testid="played">
							<span class="sr-only">{played.label}:</span>
							<Moves scramble={played.moves} step={status?.step} />
						</p>
					{:else if !message}
						<p class="text-base-content/70">
							Drag a piece to turn a layer. Drag beside the cube to look around.
						</p>
					{/if}
				</div>
				<div class="flex justify-center gap-2">
					<button type="button" class="btn btn-primary" disabled={!!waiting} onclick={scramble}>
						{#if waiting === 'scramble'}
							<span class="loading loading-sm loading-spinner" aria-hidden="true"></span>
						{/if}
						Scramble
					</button>
					<button
						type="button"
						class="btn w-24 btn-soft"
						disabled={!!waiting || nothingToSolve}
						aria-label={waiting === 'solution' ? 'Solve' : undefined}
						onclick={solve}
					>
						{#if waiting === 'solution'}
							<span class="loading loading-sm loading-spinner" aria-hidden="true"></span>
						{:else}
							{solving === 'playing' ? 'Pause' : solving === 'paused' ? 'Resume' : 'Solve'}
						{/if}
					</button>
					<button
						type="button"
						class="btn btn-square btn-soft"
						disabled={!turns.length}
						aria-label="Undo turn"
						title="Undo turn"
						onclick={undo}
					>
						<Undo2Icon class="size-5" aria-hidden="true" />
					</button>
					<button
						type="button"
						class="btn btn-square btn-soft"
						aria-label="Reset cube"
						title="Reset cube"
						onclick={reset}
					>
						<RotateCcwIcon class="size-5" aria-hidden="true" />
					</button>
				</div>
			</div>
		{/if}
	</div>
</section>

<style>
	.room {
		flex: 1 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.room :global(.cube) {
		flex: 1 0 12rem;
	}
	/* A phone on its side: the controls beside the cube. */
	@media (min-width: 560px) and (max-width: 1023px) and (max-height: 500px) {
		.room {
			flex-direction: row;
			padding: 0.5rem;
		}
		.controls {
			width: 20rem;
		}
	}
</style>
