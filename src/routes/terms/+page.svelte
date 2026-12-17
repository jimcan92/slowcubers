<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalHeader from '#lib/legal/LegalHeader.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Terms of use · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<LegalHeader title="Terms of use" />

	<h2 class="mt-4 text-lg font-semibold">Who can join</h2>
	<p>
		Accounts are for people aged 13 and up. Members aged 13 to 17 get extra protections described in
		the <a class="link" href={resolve('/privacy/kids')}>notice for young cubers</a>. The timer works
		for everyone without an account.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Your account</h2>
	<p>
		You log in with Google or Facebook. Keep those accounts safe. One person, one SlowCubers
		account. Pick a handle and display name that are not offensive and do not pretend to be someone
		else.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Fair play</h2>
	<p>
		Times must be real solves by you, with the scramble shown. Ranked times can be checked, and top
		times may need a video. Cheating gets times removed and can get your account limited or banned.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Respect</h2>
	<p>
		No harassment, hate, scams or sharing other people's personal information. Moderators review
		reports, give a reason for every decision and log it. You can appeal a decision once.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Your content</h2>
	<p>
		You own what you post. You let SlowCubers show it on the site and in community posts while it is
		on the site.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Store</h2>
	<p>
		The store is a bulletin board: SlowCubers lists items, buyers and sellers deal with each other
		directly, and no payment goes through the site. Read the
		<a class="link" href={resolve('/store-rules')}>store rules</a>.
	</p>

	<h2 class="mt-4 text-lg font-semibold">WCA</h2>
	<p>
		Official results come from the World Cube Association results export. SlowCubers is not run by
		or affiliated with the WCA.
	</p>

	<h2 class="mt-4 text-lg font-semibold">No warranty</h2>
	<p>
		SlowCubers is a free community project provided as is. We try to keep it running and accurate
		but cannot promise it always will be.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Contact</h2>
	<p>
		{#if data.dpoEmail}Write to <a class="link" href={`mailto:${data.dpoEmail}`}>
				{data.dpoEmail}
			</a>.{:else}Contact address to be announced.{/if}
		Privacy questions: see the <a class="link" href={resolve('/privacy')}>privacy notice</a>.
	</p>
</article>
