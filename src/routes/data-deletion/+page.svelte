<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalHeader from '#lib/legal/LegalHeader.svelte';

	let { data } = $props();

	const LABELS = {
		received: {
			text: 'Received',
			note: 'We have your request and will start shortly.',
			cls: 'alert-info'
		},
		in_progress: {
			text: 'In progress',
			note: 'Your account is hidden and will be erased within 7 days.',
			cls: 'alert-info'
		},
		done: { text: 'Done', note: 'Your data has been deleted.', cls: 'alert-success' },
		not_found: {
			text: 'Not found',
			note: 'We could not find a request with this code. Check the code and try again.',
			cls: 'alert-warning'
		}
	} as const;

	const info = $derived(data.status ? LABELS[data.status] : null);
</script>

<svelte:head><title>Data deletion · SlowCubers</title></svelte:head>

<article class="flex max-w-prose flex-col gap-3">
	<LegalHeader title="Data deletion" />

	{#if data.code && info}
		<div role="status" class="alert {info.cls}" data-testid="deletion-status">
			<div>
				<p class="font-semibold">Status: {info.text}</p>
				<p class="text-sm">
					Request <code class="font-mono break-all">{data.code}</code>. {data.limited
						? 'Too many lookups, try again in a minute.'
						: info.note}
				</p>
			</div>
		</div>
	{/if}

	<h2 class="mt-4 text-lg font-semibold">Delete your SlowCubers data yourself</h2>
	<ol class="list-decimal pl-6">
		<li>Log in with Google or Facebook.</li>
		<li>
			Open <a class="link" href={resolve('/me/data')}>Your data</a> and choose Delete account.
		</li>
		<li>Type your handle to confirm.</li>
	</ol>
	<p>
		Your profile, solves, ranks and listings are hidden right away and erased after 7 days. Log in
		within those 7 days if you change your mind.
	</p>

	<h2 class="mt-4 text-lg font-semibold">If you removed SlowCubers from Facebook</h2>
	<p>
		Facebook tells us and we act on it automatically. If Facebook was your only way to log in, your
		whole account is deleted the same way. If you also log in with Google, we only remove the
		Facebook link. Facebook gives you a confirmation code; check its status here.
	</p>

	<form method="GET" class="flex flex-col gap-2 sm:flex-row sm:items-end">
		<label class="fieldset grow">
			<span class="fieldset-legend">Confirmation code</span>
			<input
				name="code"
				class="input w-full font-mono"
				required
				maxlength="64"
				value={data.code ?? ''}
			/>
		</label>
		<button class="btn btn-primary">Check status</button>
	</form>
</article>
