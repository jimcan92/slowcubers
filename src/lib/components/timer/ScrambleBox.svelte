<script lang="ts">
	import ImageIcon from '@lucide/svelte/icons/image';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import Moves from './Moves.svelte';
	import ScrambleModal from './ScrambleModal.svelte';
	import type { Size } from '#lib/states/timer.svelte.ts';

	let {
		zoomed = $bindable(false),
		eventId,
		scramble,
		loading,
		size = 'm',
		drawing = false,
		onnext
	}: {
		/** The large view is open. */ zoomed?: boolean;
		eventId: string;
		scramble: string;
		loading: boolean;
		size?: Size;
		/** Add a button for the drawing, where the page may not show it. */
		drawing?: boolean;
		onnext: () => void;
	} = $props();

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
		<button
			type="button"
			title="Show scramble larger"
			aria-haspopup="dialog"
			onclick={() => (zoomed = true)}
			class="scramble cursor-pointer rounded-field hover:bg-base-200 min-w-0 flex-1 self-center overflow-y-auto text-center font-mono leading-relaxed break-words lg:whitespace-pre-line"
			data-length={length}
			style:--factor={FACTOR[size]}
			data-testid="scramble"
		>
			<Moves {scramble} />
		</button>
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
		{#if drawing}
			<button
				type="button"
				class="btn btn-square btn-ghost"
				aria-label="Show scramble drawing"
				title="Show scramble drawing"
				aria-haspopup="dialog"
				onclick={() => (zoomed = true)}
				disabled={!scramble}
			>
				<ImageIcon class="size-5" />
			</button>
		{/if}
	</div>
</div>

<ScrambleModal bind:open={zoomed} {eventId} {scramble} />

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
