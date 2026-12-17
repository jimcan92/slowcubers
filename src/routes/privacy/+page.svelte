<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Privacy notice · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<h1 class="text-2xl font-bold">Privacy notice</h1>
	<p class="text-sm text-base-content/70">Last updated: 17 December 2026 · Draft</p>
	<h2 class="mt-4 text-lg font-semibold">What we collect</h2>
	<p>
		Your login provider ID (Google or Facebook), email, display name, handle, age bracket, the place
		you choose, your solves and, if you claim one, your WCA ID.
	</p>
	<h2 class="mt-4 text-lg font-semibold">Why</h2>
	<p>
		To sync your solves, show rankings, run the store and keep the site fair. We do not sell your
		data.
	</p>
	<h2 class="mt-4 text-lg font-semibold">Your rights</h2>
	<p>
		Under the Data Privacy Act of 2012 (RA 10173) you can see, download, correct and delete your
		data from <a class="link" href={resolve('/me/data')}>Your data</a>.
	</p>
	<h2 class="mt-4 text-lg font-semibold">Kids</h2>
	<p>
		Cubers aged 13 to 17 get extra protections. Read the <a
			class="link"
			href={resolve('/privacy/kids')}
		>
			kids privacy notice
		</a>.
	</p>
</article>
