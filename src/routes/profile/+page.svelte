<script lang="ts">
	import ComingSoon from '#lib/components/ComingSoon.svelte';
</script>

<ComingSoon
	title="Your profile"
	intro="Sign in to keep your solves across devices, set your region, city and school for the leaderboards, and link your WCA ID so your official results show beside your practice times."
>
	<div class="card max-w-md border border-base-300 bg-base-100">
		<div class="card-body">
			<fieldset class="fieldset">
				<legend class="fieldset-legend">WCA ID</legend>
				<input class="input w-full font-mono uppercase" placeholder="2019CANT01" disabled />
				<p class="label whitespace-normal">
					Linking uses your WCA account, so only you can claim your ID. Find yours on
					<a class="link" href="https://www.worldcubeassociation.org/persons" rel="noopener">worldcubeassociation.org</a>.
				</p>
			</fieldset>
		</div>
	</div>
</ComingSoon>
