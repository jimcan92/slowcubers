<script lang="ts">
	import { page } from '$app/state';
	import ErrorPanel from '#lib/components/ErrorPanel.svelte';

	const errorId = $derived((page.error as { id?: string } | null)?.id);
</script>

<svelte:head><title>{page.status} · SlowCubers</title></svelte:head>

<ErrorPanel
	status={page.status}
	message={page.error?.message ?? 'Something went wrong'}
	{errorId}
/>
