<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';

	let { title, intro, children }: { title: string; intro: string; children?: Snippet } = $props();
</script>

<svelte:head><title>{title} · SlowCubers</title></svelte:head>

<section class="flex flex-col gap-4">
	<div class="flex flex-wrap items-center gap-2">
		<h1 class="text-2xl font-bold">{title}</h1>
		<Badge variant="secondary">Coming soon</Badge>
	</div>
	<p class="max-w-prose text-muted-foreground">{intro}</p>
	{@render children?.()}
</section>
