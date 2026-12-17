<script lang="ts">
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<ComingSoon
	title="Your profile"
	intro="Sign in to keep your solves across devices, set your region, city and school for the leaderboards, and link your WCA ID so your official results show beside your practice times."
>
	<div class="card max-w-md space-y-3 p-5">
		<label class="block text-sm font-medium" for="wca">WCA ID</label>
		<input id="wca" class="input font-mono uppercase" placeholder="2019CANT01" disabled />
		<p class="muted text-xs">
			Linking uses your WCA account, so only you can claim your ID. Find yours on
			<a class="underline" href="https://www.worldcubeassociation.org/persons" rel="noopener">worldcubeassociation.org</a>.
		</p>
	</div>
</ComingSoon>
