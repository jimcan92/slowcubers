<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Terms of use · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<h1 class="text-2xl font-bold">Terms of use</h1>
	<p class="text-sm text-base-content/70">Last updated: 17 December 2026 · Draft</p>
	<h2 class="mt-4 text-lg font-semibold">Fair play</h2>
	<p>
		Times you submit must be real solves by you. Cheating gets times removed and can get your
		account banned.
	</p>
	<h2 class="mt-4 text-lg font-semibold">Your content</h2>
	<p>You own what you post. You let us show it on SlowCubers.</p>
	<h2 class="mt-4 text-lg font-semibold">Store</h2>
	<p>
		SlowCubers only lists items. Buyers and sellers deal with each other directly. See the <a
			class="link"
			href={resolve('/store-rules')}
		>
			store rules
		</a>.
	</p>
</article>
