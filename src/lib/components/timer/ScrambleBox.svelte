<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import Maximize2Icon from '@lucide/svelte/icons/maximize-2';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import Undo2Icon from '@lucide/svelte/icons/undo-2';
	import Moves from './Moves.svelte';
	import ScrambleModal from './ScrambleModal.svelte';
	import { copyText } from '#lib/states/solve-actions.ts';
	import type { Size } from '#lib/states/timer.svelte.ts';

	let {
		zoomed = $bindable(false),
		eventId,
		scramble,
		loading,
		size = 'm',
		drawing = true,
		fill = false,
		hasPrevious = false,
		onnext,
		onprevious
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
		/** There is a scramble to go back to. */
		hasPrevious?: boolean;
		onnext: () => void;
		/** Brings back the scramble before this one. Without it the menu does not offer that. */
		onprevious?: () => void;
	} = $props();

	const id = $props.id();
	let dropdown = $state<HTMLDetailsElement>();
	let trigger = $state<HTMLElement>();

	function close() {
		if (!dropdown?.open) return;
		const focused = dropdown.contains(document.activeElement);
		dropdown.open = false;
		// Not after a tap: the focus is on nothing then, and Space belongs to the timer.
		if (focused) trigger?.focus();
	}

	// Also when Alt+N asked for the new scramble.
	$effect(() => {
		if (loading) close();
	});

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
	 * longest move.
	 */
	const twoLines = $derived.by(() => {
		const longest = Math.max(0, ...scramble.split(/\s+/).map((move) => move.length));
		return Math.max(1, Math.ceil((scramble.length + longest - 1) / 2));
	});
	/** 32 fits every 3x3 scramble (21 moves), so its size stays the same. */
	const lineChars = $derived(Math.max(32, twoLines));
</script>

<svelte:window
	onkeydown={(e) => e.key === 'Escape' && close()}
	onpointerdown={(e) => {
		if (dropdown?.open && !dropdown.contains(e.target as Node)) dropdown.open = false;
	}}
/>

{#snippet item(
	Icon: typeof CopyIcon,
	label: string,
	run: () => void,
	{ disabled = false, shortcut = '', dialog = false } = {}
)}
	<li>
		<button
			type="button"
			{disabled}
			aria-haspopup={dialog ? 'dialog' : undefined}
			aria-keyshortcuts={shortcut || undefined}
			onclick={() => {
				close();
				run();
			}}
		>
			<Icon class="size-4" aria-hidden="true" />
			<span>{label}</span>
			{#if shortcut}
				<kbd class="kbd kbd-sm max-lg:hidden" aria-hidden="true">{shortcut}</kbd>
			{/if}
		</button>
	</li>
{/snippet}

<!-- Above the timer, which comes later in the page, for the menu to lie over it. Below the bars (z-20),
     whose own menus lie over this. -->
<div class={['relative z-10 flex min-w-0 flex-1 items-start', fill && 'fill']}>
	<div class="space min-w-0 flex-1 self-center">
		<div class="relative min-w-0">
			<details
				bind:this={dropdown}
				class="dropdown dropdown-center block"
				onfocusout={(e) => {
					// To nothing: a tap, or the page that gives Space back to the timer. Closing here would make
					// the click on the trigger open the menu again.
					const to = e.relatedTarget as Node | null;
					if (to && dropdown && !dropdown.contains(to)) dropdown.open = false;
				}}
			>
				<!-- Named by its own text and what it opens. -->
				<summary
					bind:this={trigger}
					id="{id}-scramble"
					aria-labelledby="{id}-scramble {id}-menu"
					class={[
						'scramble rounded-field hover:bg-base-200 block cursor-pointer overflow-y-auto text-center font-mono leading-relaxed break-words lg:whitespace-pre-line',
						!scramble && 'text-base-content/70'
					]}
					data-length={length}
					style:--factor={FACTOR[size]}
					style:--line={lineChars}
					style:--two-lines={twoLines}
					data-testid={scramble ? 'scramble' : 'scramble-loading'}
				>
					{#if scramble}
						<Moves {scramble} />
					{:else}
						{loading ? 'Generating scramble…' : 'No scramble'}
					{/if}
				</summary>
				<ul
					tabindex="-1"
					class="actions dropdown-content menu z-40 my-2 w-60 flex-nowrap rounded-box border border-base-300 bg-base-200 p-2 shadow-lg"
					data-testid="scramble-menu"
				>
					{@render item(RefreshCwIcon, 'New scramble', onnext, {
						disabled: loading,
						shortcut: 'Alt+N'
					})}
					{#if onprevious}
						{@render item(Undo2Icon, 'Previous scramble', onprevious, { disabled: !hasPrevious })}
					{/if}
					{@render item(CopyIcon, 'Copy scramble', () => copyText(scramble, 'Scramble copied'), {
						disabled: !scramble
					})}
					{@render item(Maximize2Icon, 'Show larger', () => (zoomed = true), {
						disabled: !scramble,
						dialog: true
					})}
				</ul>
			</details>
			<span id="{id}-menu" hidden>Scramble menu</span>
			<!-- In the empty strip under the last line, so it takes no room from the text. -->
			<ChevronDownIcon
				class="pointer-events-none absolute -bottom-1.5 left-1/2 size-4 -translate-x-1/2 text-base-content/70"
				aria-hidden="true"
			/>
		</div>
	</div>
</div>

<ScrambleModal bind:open={zoomed} {eventId} {scramble} {drawing} />

<style>
	.scramble {
		--base: 1.2rem;
		/* Most 3x3 scrambles take two lines on a phone and some take three: room for both. */
		min-height: calc(var(--base) * var(--factor) * 1.625 * 3);
		max-height: 30dvh;
		align-content: safe center;
		text-wrap: balance;
		font-size: max(0.75rem, calc(var(--base) * var(--factor)));
	}
	.scramble[data-length='medium'] {
		--base: 0.95rem;
	}
	.scramble[data-length='long'] {
		--base: 0.8rem;
	}
	/* Phones: a short scramble gets larger, up to a quarter, until its two lines take the whole
	   width. Two lines at that size are lower than the three there is room for. */
	@media (max-width: 1023px) {
		.space {
			container-type: inline-size;
		}
		.scramble[data-length='short'] {
			font-size: clamp(
				var(--base) * var(--factor),
				100cqw / (var(--two-lines) * 0.62),
				var(--base) * var(--factor) * 1.25
			);
		}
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
		/* Below the text it would reach under the tabs. */
		.actions {
			top: 0;
			margin-top: 0;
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
		.space {
			container-type: inline-size;
		}
		/* Between the sidebar and the solves every 3x3 scramble still takes two lines (see lineChars), or
		   the digits below would move. */
		.scramble {
			min-height: 2lh;
			--base: min(1.75rem, 100cqw / (32 * 0.62));
		}
		.scramble[data-length='medium'] {
			--base: 1.35rem;
		}
		.scramble[data-length='long'] {
			--base: 1.05rem;
		}
	}
</style>
