<script lang="ts">
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { LEGAL_DRAFT, LEGAL_LAST_UPDATED } from './versions.ts';
</script>

<header class="flex flex-col gap-1">
	<PageTitle />
	<p class="flex flex-wrap items-center gap-2 text-sm text-base-content/70">
		<span>Last updated: {LEGAL_LAST_UPDATED}</span>
		{#if LEGAL_DRAFT}
			<span class="badge badge-sm badge-warning" data-testid="legal-draft">
				DRAFT — pending review
			</span>
		{/if}
	</p>
</header>
