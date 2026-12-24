<script lang="ts">
	import type { Snippet } from 'svelte';
	import { closeContext, openContext } from '#lib/cube3d/context.ts';
	import type { CubeEngine, CubeStatus } from '#lib/cube3d/engine.ts';
	import type { Move } from '#lib/algs/cube.ts';

	let {
		label,
		cube = $bindable(),
		phase = $bindable('loading'),
		onready,
		onchange,
		onturn,
		fallback,
		class: cls
	}: {
		/** What the picture shows. */
		label: string;
		/** For the buttons around it. Undefined until it is ready. */
		cube?: CubeEngine;
		/** `lost`: the browser took it away and may give it back. */
		phase?: 'loading' | 'ready' | 'lost' | 'failed';
		/** Puts the cube in its first position. */
		onready: (cube: CubeEngine) => void;
		onchange?: (status: CubeStatus) => void;
		/** A layer was turned by dragging it. */
		onturn?: (move: Move) => void;
		/** Shown in the same space whenever the cube is not. */
		fallback: Snippet;
		/** Its size. */
		class?: string;
	} = $props();

	let host: HTMLElement;
	let stickers = $state('');
	const ready = $derived(phase === 'ready');

	function start(canvas: HTMLCanvasElement) {
		const context = openContext(canvas);
		if (!context) {
			phase = 'failed';
			return;
		}
		let engine: CubeEngine | undefined;
		let closed = false;
		const load = async () => {
			// three.js is large: only who sees a cube loads it.
			const { createCube } = await import('#lib/cube3d/engine.ts');
			if (closed) return;
			engine = createCube({
				host,
				canvas,
				context,
				onchange: (status) => {
					stickers = status.state;
					onchange?.(status);
				},
				onturn: (move) => onturn?.(move),
				onlost: (lost) => (phase = lost ? 'lost' : 'ready')
			});
			onready(engine);
			stickers = engine.status.state;
			cube = engine;
			phase = 'ready';
		};
		load().catch(() => {
			if (closed) return;
			engine?.dispose();
			engine = undefined;
			closeContext(context);
			phase = 'failed';
		});
		return () => {
			closed = true;
			if (engine) engine.dispose();
			else closeContext(context);
			cube = undefined;
		};
	}
</script>

<div class={['room relative isolate overflow-hidden rounded-box', cls]}>
	{#if !ready}
		<div class="absolute inset-0 grid grid-rows-1 place-items-center p-3">{@render fallback()}</div>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		bind:this={host}
		class={[
			'absolute inset-0 touch-none rounded-box -outline-offset-2 select-none',
			ready ? 'cursor-grab active:cursor-grabbing' : 'invisible'
		]}
		tabindex={ready ? 0 : undefined}
		role={ready ? 'group' : undefined}
		aria-label={ready
			? 'Cube. Drag it to turn a layer; look around with the arrow keys.'
			: undefined}
		aria-hidden={ready ? undefined : 'true'}
		data-testid="cube"
		data-state={stickers}
	>
		<div class="ground" aria-hidden="true"></div>
		<canvas
			class="absolute inset-0 size-full"
			role={ready ? 'img' : undefined}
			aria-label={ready ? label : undefined}
			{@attach start}
		></canvas>
	</div>
</div>

<style>
	/* As dark as Cube Lab in every theme, so white and yellow stand out. */
	.room {
		background:
			radial-gradient(
				circle closest-side,
				rgb(255 196 120 / 0.12),
				rgb(255 179 92 / 0.06) 45%,
				transparent
			),
			#101217;
	}
	/* The shadow where the cube would stand, whatever the shape of the space. */
	.ground {
		position: absolute;
		top: 80%;
		left: 50%;
		height: 12%;
		aspect-ratio: 5;
		translate: -50% 0;
		background: radial-gradient(closest-side, rgb(0 0 0 / 0.55), transparent);
	}
</style>
