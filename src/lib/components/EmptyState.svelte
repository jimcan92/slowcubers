<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	let {
		icon: Icon,
		title,
		body,
		action
	}: { icon: Component; title: string; body: string; action?: Snippet } = $props();
</script>

<div
	class="flex flex-col items-center gap-2 rounded-box border border-dashed border-base-300 p-8 text-center"
>
	<div class="grid size-10 place-items-center rounded-field bg-base-200">
		<Icon class="size-5" />
	</div>
	<h2 class="font-semibold">{title}</h2>
	<p class="max-w-sm text-sm text-base-content/70">{body}</p>
	{@render action?.()}
</div>
