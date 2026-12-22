<script lang="ts">
	import Maximize2Icon from '@lucide/svelte/icons/maximize-2';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import Modal from '#lib/components/Modal.svelte';
	import Moves from './Moves.svelte';
	import type { Size } from '#lib/states/timer.svelte.ts';

	let {
		scramble,
		loading,
		size = 'm',
		onnext
	}: { scramble: string; loading: boolean; size?: Size; onnext: () => void } = $props();

	let zoomed = $state(false);

	const FACTOR: Record<Size, number> = { s: 0.85, m: 1, l: 1.2, xl: 1.4 };
	/** Big-cube and Megaminx scrambles are long: start smaller so the timer keeps its room. */
	const lengthOf = (s: string) => (s.length > 200 ? 'long' : s.length > 90 ? 'medium' : 'short');
	// While the next scramble loads, keep the last one's size: the timer below must not move.
	let length = $state('short');
	$effect.pre(() => {
		if (scramble) length = lengthOf(scramble);
	});
</script>

<div class="flex items-start gap-1">
	{#if scramble}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (long scrambles scroll) -->
		<p
			class="scramble min-w-0 flex-1 self-center overflow-y-auto text-center font-mono leading-relaxed break-words lg:whitespace-pre-line"
			data-length={length}
			style:--factor={FACTOR[size]}
			tabindex={length === 'long' ? 0 : undefined}
			data-testid="scramble"
		>
			<Moves {scramble} />
		</p>
	{:else}
		<p
			class="scramble min-w-0 flex-1 self-center text-center font-mono leading-relaxed text-base-content/70"
			data-length={length}
			style:--factor={FACTOR[size]}
			data-testid="scramble-loading"
		>
			{loading ? 'Generating scramble…' : 'No scramble'}
		</p>
	{/if}
	<div class="flex flex-col sm:flex-row">
		<button
			type="button"
			class="btn btn-square btn-ghost"
			aria-label="New scramble"
			title="New scramble (Alt+N)"
			onclick={onnext}
			disabled={loading}
		>
			<RefreshCwIcon class={['size-5', loading && 'motion-safe:animate-spin']} />
		</button>
		<button
			type="button"
			class="btn btn-square btn-ghost"
			aria-label="Show scramble larger"
			title="Show scramble larger"
			disabled={!scramble}
			onclick={() => (zoomed = true)}
		>
			<Maximize2Icon class="size-5" />
		</button>
	</div>
</div>

<Modal bind:open={zoomed} title="Scramble" wide>
	<p class="font-mono text-2xl leading-relaxed break-words sm:text-4xl sm:leading-relaxed">
		<Moves {scramble} />
	</p>
</Modal>

<style>
	.scramble {
		--base: 1.2rem;
		/* Most 3x3 scrambles take two lines on a phone and some take three: room for both. */
		min-height: 3lh;
		max-height: 30dvh;
		align-content: center;
		text-wrap: balance;
		font-size: max(0.75rem, calc(var(--base) * var(--factor)));
	}
	.scramble[data-length='medium'] {
		--base: 0.95rem;
	}
	.scramble[data-length='long'] {
		--base: 0.8rem;
	}
	@media (min-width: 1024px) {
		.scramble {
			min-height: 2lh;
			--base: 1.75rem;
		}
		.scramble[data-length='medium'] {
			--base: 1.35rem;
		}
		.scramble[data-length='long'] {
			--base: 1.05rem;
		}
	}
</style>
