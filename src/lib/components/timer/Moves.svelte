<script lang="ts">
	let {
		scramble,
		step
	}: {
		scramble: string;
		/** The move that a cube is turning now, counted from 0. */
		step?: number;
	} = $props();

	// Whitespace is kept (Megaminx has a line per row); a move like `D--` never wraps in half.
	const parts = $derived(scramble.split(/(\s+)/));
</script>

{#each parts as part, i (i)}{#if i % 2}{part}{:else}<span
			class={['whitespace-nowrap', i === step! * 2 && 'step']}
			aria-current={i === step! * 2 ? 'step' : undefined}
		>
			{part}
		</span>{/if}{/each}

<style>
	/* The margin takes back the room around it, so the text does not move. */
	.step {
		margin-inline: -0.2em;
		padding: 0.15em 0.2em;
		border-radius: 0.2em;
		background: var(--color-primary);
		color: var(--color-primary-content);
	}
</style>
