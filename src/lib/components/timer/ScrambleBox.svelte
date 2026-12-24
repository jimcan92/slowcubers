<script lang="ts">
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
		drawing = true,
		fill = false,
		onnext
	}: {
		/** The large view is open. */ zoomed?: boolean;
		eventId: string;
		scramble: string;
		loading: boolean;
		size?: Size;
		/** False when the drawing would give something away (see ScrambleModal). */
		drawing?: boolean;
		/** Fill the height the page gives it, and size the text to fit, so no scramble moves the page. */
		fill?: boolean;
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
	/**
	 * Characters a line must hold for the scramble to take two lines. A line can end early by the
	 * longest move. 32 fits every 3x3 scramble (21 moves), so its size stays the same.
	 */
	const lineChars = $derived.by(() => {
		const longest = Math.max(0, ...scramble.split(/\s+/).map((move) => move.length));
		return Math.max(32, Math.ceil((scramble.length + longest - 1) / 2));
	});
</script>

<div class={['flex min-w-0 flex-1 items-start gap-1', fill && 'fill']}>
	<div class="space min-w-0 flex-1 self-center">
		{#if scramble}
			<button
				type="button"
				title="Show scramble larger"
				aria-haspopup="dialog"
				onclick={() => (zoomed = true)}
				class="scramble cursor-pointer rounded-field hover:bg-base-200 block w-full overflow-y-auto text-center font-mono leading-relaxed break-words lg:whitespace-pre-line"
				data-length={length}
				style:--factor={FACTOR[size]}
				style:--line={lineChars}
				data-testid="scramble"
			>
				<Moves {scramble} />
			</button>
		{:else}
			<p
				class="scramble text-center font-mono leading-relaxed text-base-content/70"
				data-length={length}
				style:--factor={FACTOR[size]}
				style:--line={lineChars}
				data-testid="scramble-loading"
			>
				{loading ? 'Generating scramble…' : 'No scramble'}
			</p>
		{/if}
	</div>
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
	</div>
</div>

<ScrambleModal bind:open={zoomed} {eventId} {scramble} {drawing} />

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
	.fill .space {
		align-self: stretch;
		display: grid;
		align-items: center;
		container-type: size;
	}
	/* The largest size at which a 3x3 scramble (62 characters at most) fits: on two lines of 32
	   characters, three of 22 or four of 17. A character is 0.6em wide and a line 1.625em high. */
	.fill .scramble {
		min-height: 0;
		max-height: 100cqh;
		font-size: max(
			0.75rem,
			min(
				calc(var(--base) * var(--factor)),
				max(min(30.7cqh, 5.04cqw), min(20.5cqh, 7.33cqw), min(15.3cqh, 9.48cqw))
			)
		);
	}
	@media (min-width: 560px) and (max-width: 1023px) and (max-height: 500px) {
		/* The page gives this a height that no scramble changes; the text is sized to fit two lines. */
		.space {
			align-self: stretch;
			display: grid;
			align-items: center;
			container-type: size;
		}
		.scramble {
			min-height: 0;
			max-height: 100cqh;
		}
		/* A character is 0.6em wide and a line 1.625em high (leading-relaxed). */
		.scramble[data-length='short'] {
			font-size: max(
				0.75rem,
				min(calc(var(--base) * var(--factor)), calc(100cqw / (var(--line) * 0.62)), 30cqh)
			);
		}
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
