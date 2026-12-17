<script lang="ts">
	import { LEGAL_DRAFT, LEGAL_LAST_UPDATED } from './versions.ts';

	let { title }: { title: string } = $props();
</script>

<header class="flex flex-col gap-1">
	<h1 class="text-2xl font-bold">{title}</h1>
	<p class="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
		<span>Last updated: {LEGAL_LAST_UPDATED}</span>
		{#if LEGAL_DRAFT}
			<span class="badge badge-sm badge-warning" data-testid="legal-draft">
				DRAFT — pending review
			</span>
		{/if}
	</p>
</header>
