<script lang="ts">
	import { page } from '$app/state';
	import { pageBar } from './page-bar.ts';

	let { class: cls }: { class?: string } = $props();
	const bar = $derived(pageBar(page));
</script>

<!-- On phones the header has the title as the heading (+layout.svelte), unless there is a longer one. -->
<h1 class={['text-2xl font-bold', !bar?.heading && 'max-lg:hidden', cls]}>
	{bar?.heading ?? bar?.title}
</h1>
