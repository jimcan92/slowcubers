<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalHeader from '#lib/legal/LegalHeader.svelte';

	let { data } = $props();

	const rows = [
		['Name and email from Google or Facebook', 'Login and account recovery', 'No'],
		['Handle and display name', 'Your profile and the rankings', 'Yes'],
		['Age bracket (13–17 or 18+)', 'Protections for minors and the store age limit', 'No'],
		[
			'Place (Philippine region, province, city)',
			'Regional rankings',
			'City or province only, or the country if abroad'
		],
		['School (optional)', 'School rankings', 'Only if you turn it on'],
		['Solves and personal bests', 'Your timer history and the rankings', 'Ranked PBs only'],
		['Comments on your solves (optional)', 'Your own notes, on all your devices', 'No'],
		['Friends, requests and blocks', 'To show friends what you choose to share', 'No'],
		['WCA ID (if you claim one)', 'Verified badge and official results', 'Yes, unless you hide it'],
		['Hashed IP address and browser type', 'Security and abuse prevention', 'No']
	];
</script>

<svelte:head><title>Privacy notice · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<LegalHeader />

	<p>
		SlowCubers is a community site for Filipino speedcubers. This notice explains what personal data
		we collect, why, who can see it, how long we keep it and your rights under the Data Privacy Act
		of 2012 (Republic Act No. 10173) and its implementing rules. Aged 13 to 17? Read the
		<a class="link" href={resolve('/privacy/kids')}>short notice for young cubers</a>.
	</p>

	<h2 class="mt-4 text-lg font-semibold">What we collect, why, and who sees it</h2>
	<div class="overflow-x-auto rounded-box border border-base-300">
		<table class="table table-sm">
			<thead><tr><th>Data</th><th>Why</th><th>Public?</th></tr></thead>
			<tbody>
				{#each rows as [what, why, pub] (what)}
					<tr><td>{what}</td><td>{why}</td><td>{pub}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p>
		We never ask for your birthday, full address, phone number or password. We do not save your
		Google or Facebook profile photo; your avatar shows your initials. The timer works without an
		account, and solves made without an account stay on your device.
	</p>

	<h2 class="mt-4 text-lg font-semibold">How we count visits</h2>
	<p>
		We count how many devices open the app each day, are new, finish a solve or use the installed
		app, and which of our own links they came from. We keep only daily totals, without your name,
		account, IP address or an id. Your device remembers in its own storage that it was already
		counted. Browsers that ask not to be tracked are not counted.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Friends</h2>
	<p>
		Friends is optional, and it shares nothing until you turn it on. You choose if Friends shows
		your best times, your activity (how many solves you did lately and the events with a new best)
		or your latest 100 solves in each event with their day. Activity and solves are only shown up to
		yesterday. Both sides must agree to be friends. You can stop sharing, unfriend or block someone
		at any time.
	</p>
	<p>
		You also choose who can send you requests: anyone who knows your handle, or only people with
		your friend link or QR code. For members aged 13 to 17 it starts as link only. A logged-in
		member who opens your friend link sees your display name and handle.
	</p>

	<h2 class="mt-4 text-lg font-semibold">What we do not do</h2>
	<ul class="list-disc pl-6">
		<li>No ads and no advertising or tracking scripts.</li>
		<li>No direct messages between members on the site.</li>
		<li>We do not sell or rent your data.</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Legal basis</h2>
	<p>
		Your consent when you create a profile, and our legitimate interest in keeping the site safe and
		the rankings fair. Your age bracket and school are treated as sensitive personal information and
		are processed only with your consent.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Where your data is kept</h2>
	<p>
		In our database and file storage (Supabase) and on our own server. Data is encrypted in transit
		(HTTPS). Only the site's server reads the database; browsers cannot query it directly.
	</p>
	<p>
		Record videos are hosted by YouTube, which receives data such as your IP address only if you
		play one.
	</p>

	<h2 class="mt-4 text-lg font-semibold">How long we keep it</h2>
	<ul class="list-disc pl-6">
		<li>Your account data: until you delete your account.</li>
		<li>
			After you delete your account: hidden right away, erased after 7 days (you can restore it
			within those 7 days).
		</li>
		<li>
			Friend requests that were not accepted: erased within 32 days after they were sent or
			declined.
		</li>
		<li>Hashed IP addresses and browser type: 90 days.</li>
		<li>Security and admin audit log: 1 year.</li>
		<li>Backups: expire within 30 days.</li>
		<li>
			Moderation decisions and audit entries keep only a bare account number, with no name, as abuse
			records.
		</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Your rights</h2>
	<ul class="list-disc pl-6">
		<li>
			<b>Access and portability:</b> download everything as JSON (and your solves as CSV) from
			<a class="link" href={resolve('/me/data')}>Your data</a>.
		</li>
		<li>
			<b>Correction:</b> edit your profile in
			<a class="link" href={resolve('/me/profile')}>Edit profile</a>.
		</li>
		<li>
			<b>Erasure:</b> delete your account from
			<a class="link" href={resolve('/me/data')}>Your data</a>. If you remove SlowCubers from your
			Facebook settings, we delete your data too; see
			<a class="link" href={resolve('/data-deletion')}>Data deletion</a>.
		</li>
		<li><b>Object and withdraw consent:</b> turn off optional settings or delete your account.</li>
	</ul>

	<h2 class="mt-4 text-lg font-semibold">Data protection officer</h2>
	<p>
		Contact our DPO at
		{#if data.dpoEmail}
			<a class="link" href={`mailto:${data.dpoEmail}`} data-testid="dpo-email">{data.dpoEmail}</a>.
		{:else}
			<span data-testid="dpo-email">an address to be announced</span>.
		{/if}
		We answer within 15 days. If you are not satisfied, you can complain to the National Privacy Commission
		at <a class="link" href="https://privacy.gov.ph" rel="noopener noreferrer">privacy.gov.ph</a>.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Data breaches</h2>
	<p>
		If a breach puts your data at real risk, we notify the National Privacy Commission and the
		affected members within 72 hours of knowing about it, and the parents or guardians of affected
		minors.
	</p>

	<h2 class="mt-4 text-lg font-semibold">Changes</h2>
	<p>
		When this notice changes we update the date above and, for important changes, ask you to accept
		it again.
	</p>
</article>
