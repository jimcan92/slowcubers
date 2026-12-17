<script lang="ts">
	import LegalHeader from '#lib/legal/LegalHeader.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Store rules · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<LegalHeader title="Store rules" />

	<h2 class="mt-4 text-lg font-semibold">How the store works</h2>
	<p>
		The store is a bulletin board for cubes and cubing gear. Buyers and sellers talk on Messenger or
		meet up. No payment goes through SlowCubers.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Who can sell</h2>
	<ul class="list-disc pl-6">
		<li>Sellers must be 18 or older, logged in and agree to these rules.</li>
		<li>A seller with more than 10 listings in 30 days, or a business, is labelled a shop.</li>
		<li>A new seller's first 3 listings are checked by a moderator before they appear.</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Listings</h2>
	<ul class="list-disc pl-6">
		<li>Cubes and cubing gear only.</li>
		<li>1 to 4 real photos of the actual item. No stock photos.</li>
		<li>Honest condition, brand and model. Do not sell clones as originals.</li>
		<li>Prices in pesos (PHP). A real price, not a placeholder.</li>
		<li>Listings expire after 30 days; renew them from My listings. Mark items sold when sold.</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Safety</h2>
	<ul class="list-disc pl-6">
		<li>Meet in a public place. If the buyer is a minor, a parent or guardian comes along.</li>
		<li>Do not pay strangers in advance. Cash on meet-up or cash on delivery is safer.</li>
		<li>Report scams, fake items or bad behaviour with the Report button.</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Enforcement</h2>
	<p>
		Moderators can hide listings that break these rules. Three reports from different members hide a
		listing until it is reviewed. A proven scam, or putting a minor at risk, gets an immediate ban.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Complaints</h2>
	<p>
		Use the Report button on the listing, or write to
		{#if data.dpoEmail}<a class="link" href={`mailto:${data.dpoEmail}`}>
				{data.dpoEmail}
			</a>{:else}the contact address (to be announced){/if}.
	</p>
</article>
