<script lang="ts">
	let { scramble }: { scramble: string } = $props();

	// Whitespace is kept (Megaminx has a line per row); a move like `D--` never wraps in half.
	const parts = $derived(scramble.split(/(\s+)/));
</script>

{#each parts as part, i (i)}{#if i % 2}{part}{:else}<span class="whitespace-nowrap">
			{part}
		</span>{/if}{/each}
