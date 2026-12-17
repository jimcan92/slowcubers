<script lang="ts">
	let { rows = 3, label = 'Loading' }: { rows?: number; label?: string } = $props();
</script>

<div class="flex flex-col gap-3" role="status" aria-busy="true" aria-label={label}>
	{#each { length: rows }, i (i)}
		<div class="skeleton h-12 w-full"></div>
	{/each}
	<span class="sr-only">{label}…</span>
</div>
