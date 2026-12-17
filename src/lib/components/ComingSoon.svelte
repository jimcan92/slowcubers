<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, intro, children }: { title: string; intro: string; children?: Snippet } = $props();
</script>

<svelte:head><title>{title} · SlowCubers</title></svelte:head>

<section class="space-y-4">
	<div class="flex flex-wrap items-center gap-2">
		<h1 class="text-2xl font-bold">{title}</h1>
		<span class="badge bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
			Coming soon
		</span>
	</div>
	<p class="muted max-w-prose">{intro}</p>
	{@render children?.()}
</section>
