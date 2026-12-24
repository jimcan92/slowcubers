<script lang="ts">
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import { parseAlg, stateBefore } from '#lib/algs/cube.ts';
	import { paintsOf } from '#lib/algs/picture.ts';
	import { stepOf } from '#lib/algs/recognise.ts';
	import type { AlgCase } from '#lib/algs/sets.ts';
	import Cube from '#lib/components/cube/Cube.svelte';
	import Moves from '#lib/components/timer/Moves.svelte';
	import type { CubeEngine, CubeStatus } from '#lib/cube3d/engine.ts';
	import CaseImage from './CaseImage.svelte';

	/** The case stays the same as long as this is shown. */
	let { case: shown }: { case: AlgCase } = $props();

	let cube = $state.raw<CubeEngine>();
	let phase = $state<'loading' | 'ready' | 'lost' | 'failed'>('loading');
	let status = $state.raw<CubeStatus>();
	/** The algorithm that the cube is set up for. */
	let row = $state(0);
	let panel = $state<HTMLElement>();

	const moved = $derived(phase === 'ready' && (status?.changed || status?.turned));

	/** The cube from which the algorithm in this row gives a solved one. */
	function setUp(engine: CubeEngine, at: number) {
		row = at;
		const start = stateBefore(shown.algs[at]);
		engine.show(start, paintsOf(start, stepOf(shown)));
	}

	function press(at: number) {
		if (!cube) return;
		const playing = at === row ? status?.phase : 'idle';
		if (playing === 'playing') cube.pause();
		else if (playing === 'paused') cube.resume();
		else {
			setUp(cube, at);
			cube.play(parseAlg(shown.algs[at]));
		}
	}

	function reset() {
		if (!cube) return;
		setUp(cube, row);
		cube.look('top');
		// The button goes away, and the keyboard should not lose its place.
		panel?.querySelector<HTMLElement>('[tabindex]')?.focus();
	}
</script>

<div class="case">
	<div class="cube" bind:this={panel}>
		<Cube
			label={shown.name}
			class="size-full"
			bind:cube
			bind:phase
			onready={(engine) => {
				engine.look('top');
				setUp(engine, 0);
			}}
			onchange={(s) => (status = s)}
		>
			{#snippet fallback()}
				<CaseImage case={shown} class="size-full max-h-40 min-h-0" />
			{/snippet}
		</Cube>
		<button
			type="button"
			class={['btn absolute top-2 right-2 btn-square btn-sm', !moved && 'invisible']}
			aria-label="Reset cube"
			title="Reset cube"
			onclick={reset}
		>
			<RotateCcwIcon class="size-4" aria-hidden="true" />
		</button>
	</div>
	<section class="flex min-w-0 flex-col gap-2">
		<p class={['text-sm text-base-content/70', phase === 'loading' && 'invisible']}>
			{phase === 'failed'
				? 'This browser cannot show the 3D cube.'
				: 'Drag the cube to turn a layer. Drag beside it to look around.'}
		</p>
		<h3 class="font-semibold">Algorithms</h3>
		<ol class="flex flex-col gap-2">
			{#each shown.algs as alg, i (alg)}
				{@const now = i === row ? (status?.phase ?? 'idle') : 'idle'}
				<li class="flex items-center gap-2 rounded-field bg-base-200 p-2 font-mono">
					{#if phase !== 'failed'}
						<button
							type="button"
							class={['btn btn-square btn-soft btn-primary', phase !== 'ready' && 'invisible']}
							aria-label="{now === 'playing' ? 'Pause' : 'Play'} algorithm {i + 1}{now === 'ended'
								? ' again'
								: ''}"
							onclick={() => press(i)}
						>
							{#if now === 'playing'}
								<PauseIcon class="size-5" aria-hidden="true" />
							{:else if now === 'ended'}
								<RotateCcwIcon class="size-5" aria-hidden="true" />
							{:else}
								<PlayIcon class="size-5" aria-hidden="true" />
							{/if}
						</button>
					{/if}
					<!-- One element, so the row does not lay the moves out one by one. -->
					<span class="min-w-0 flex-1">
						<Moves scramble={alg} step={i === row ? status?.step : undefined} />
					</span>
				</li>
			{/each}
		</ol>
	</section>
</div>

<style>
	.case {
		--cube: clamp(10rem, 34dvh, 18rem);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	/* It stays in view while an algorithm further down plays. */
	.cube {
		position: sticky;
		top: 0;
		z-index: 1;
		height: var(--cube);
		background: var(--color-base-100);
	}
	/* Clear of the cube when the keyboard moves up through them. */
	li button {
		scroll-margin-top: calc(var(--cube) + 0.5rem);
	}
	/* A phone on its side: the cube beside the algorithms, as high as the dialog (Modal.svelte) allows. */
	@media (min-width: 560px) and (max-height: 500px) {
		.case {
			--cube: calc(88dvh - 7.75rem);
			display: grid;
			grid-template-columns: 2fr 3fr;
			align-items: start;
			/* Down to the edge of the dialog, or the cube would slide away with the last algorithm. */
			margin-bottom: -1.25rem;
		}
		section {
			padding-bottom: 1.25rem;
		}
		li button {
			scroll-margin-top: 0.5rem;
		}
	}
</style>
