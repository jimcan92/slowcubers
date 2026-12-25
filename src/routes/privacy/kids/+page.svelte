<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalHeader from '#lib/legal/LegalHeader.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Privacy for young cubers · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3 text-lg">
	<LegalHeader />

	<p>Hi! Here is what happens to your information on SlowCubers, in plain words.</p>

	<h2 class="mt-4 text-xl font-semibold">What we keep</h2>
	<ul class="list-disc pl-6">
		<li>Your name and email from Google or Facebook, so you can log in. Nobody else sees them.</li>
		<li>Your handle and display name. Use a nickname, not your real full name.</li>
		<li>That you are 13 to 17. We never ask for your birthday.</li>
		<li>Your city or province, or your country if you live abroad, for local rankings.</li>
		<li>Your solves and best times.</li>
		<li>The comments you write on your solves. Nobody else sees them.</li>
		<li>Your friends, friend requests and who you blocked.</li>
		<li>
			How many devices use the app each day and which of our links they came from. These are only
			totals, so they never say who you are.
		</li>
	</ul>

	<h2 class="mt-4 text-xl font-semibold">What other people can see</h2>
	<p>
		People who are not your friends can see your display name, handle, best times and your city or
		province, or your country if you live outside the Philippines. If you link your WCA ID, they
		also see that ID and your official WCA results, unless you hide it in Privacy settings. Your
		school is hidden unless you turn it on, and you can only turn it on if your parent or guardian
		knows.
	</p>
	<p>
		Friends see more only if you turn it on: how much you solve, your latest solves with the day, or
		your best times next to theirs. All of it starts off.
	</p>
	<p>
		At the start, only people with your friend link or QR code can send you a friend request, and
		you choose who to accept. Only accept people you know.
	</p>

	<h2 class="mt-4 text-xl font-semibold">What we never do</h2>
	<ul class="list-disc pl-6">
		<li>No ads and no tracking.</li>
		<li>No private messages with strangers on the site.</li>
		<li>You cannot sell things in the store until you are 18.</li>
		<li>We never sell your information.</li>
	</ul>

	<h2 class="mt-4 text-xl font-semibold">You are in control</h2>
	<ul class="list-disc pl-6">
		<li>
			Change your profile any time in <a class="link" href={resolve('/me/profile')}>
				Edit profile
			</a>.
		</li>
		<li>
			Choose what friends see, remove a friend or block someone in
			<a class="link" href={resolve('/friends')}>Friends</a>.
		</li>
		<li>
			Download or delete everything in <a class="link" href={resolve('/me/data')}>Your data</a>.
		</li>
		<li>
			Something feels wrong, or someone bothers you? Tell a parent or a trusted adult, use the
			Report button, and write to us at
			{#if data.dpoEmail}<a class="link" href={`mailto:${data.dpoEmail}`}>
					{data.dpoEmail}
				</a>{:else}an address to be announced{/if}.
		</li>
	</ul>

	<p class="text-base text-base-content/70">
		The full version is the <a class="link" href={resolve('/privacy')}>privacy notice</a>. It is
		fine to read it with a parent.
	</p>
</article>
