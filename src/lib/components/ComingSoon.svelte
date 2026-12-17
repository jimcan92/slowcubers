<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, intro, children }: { title: string; intro: string; children?: Snippet } = $props();
</script>

<svelte:head><title>{title} · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div class="flex flex-wrap items-center gap-2">
		<h1 class="text-2xl font-bold">{title}</h1>
		<span class="badge badge-soft badge-warning">Coming soon</span>
	</div>
	<p class="max-w-prose text-base-content/70">{intro}</p>
	{@render children?.()}
</section>
