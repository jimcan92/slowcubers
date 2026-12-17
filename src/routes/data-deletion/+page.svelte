<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const code = $derived(page.url.searchParams.get('code'));
</script>

<svelte:head><title>Data deletion · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<h1 class="text-2xl font-bold">Data deletion</h1>
	<p class="text-sm text-base-content/70">Last updated: 17 December 2026 · Draft</p>
	{#if code}
		<div role="status" class="alert">
			<span>
				Deletion request <code class="font-mono">{code}</code> was received. Your data is removed within
				7 days.
			</span>
		</div>
	{/if}
	<h2 class="mt-4 text-lg font-semibold">Delete your SlowCubers data</h2>
	<p>
		Log in and open <a class="link" href={resolve('/me/data')}>Your data</a>, then choose Delete
		account. If you removed SlowCubers from your Facebook settings, we delete your data
		automatically and you can check the status here with your confirmation code.
	</p>
</article>
