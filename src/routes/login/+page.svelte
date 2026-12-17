<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import AccountsSoon from '#lib/components/AccountsSoon.svelte';

	let { data } = $props();

	type Provider = 'google' | 'facebook';
	const LABELS: Record<Provider, string> = { google: 'Google', facebook: 'Facebook' };

	let pending = $state<Provider | null>(null);
	let failed = $state<Provider | null>(null);

	const urlError = $derived(page.url.searchParams.get('error'));
	const urlMessage = $derived(
		!urlError
			? null
			: urlError === 'account_not_linked'
				? "There's already an account with this email. Log in with Google, then link Facebook in Settings."
				: 'Login failed. Try again.'
	);

	async function signIn(provider: Provider) {
		pending = provider;
		failed = null;
		try {
			const res = await authClient.signIn.social({ provider, callbackURL: '/' });
			if (res?.error) failed = provider;
		} catch {
			failed = provider;
		} finally {
			pending = null;
		}
	}
</script>

<svelte:head><title>Log in · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-sm flex-col gap-5 py-4">
	<div>
		<h1 class="text-2xl font-bold">Log in</h1>
		<p class="mt-1 text-base-content/70">
			Sync your solves, join the rankings and list cubes for sale.
		</p>
	</div>

	{#if !data.features.db || data.features.providers.length === 0}
		<AccountsSoon />
	{:else}
		{#if urlMessage}
			<div role="alert" class="alert alert-error">
				<span>{urlMessage}</span>
			</div>
		{/if}

		{#if failed}
			<div role="alert" class="alert alert-error">
				<span>Couldn't reach {LABELS[failed]}. Check your connection and try again.</span>
				<button type="button" class="btn btn-sm" onclick={() => failed && signIn(failed)}>
					Retry
				</button>
			</div>
		{/if}

		<div class="flex flex-col gap-3">
			{#each data.features.providers as provider (provider)}
				<button
					type="button"
					class="btn btn-lg btn-outline"
					disabled={pending !== null}
					onclick={() => signIn(provider)}
				>
					{#if pending === provider}<span class="loading loading-sm loading-spinner"></span>{/if}
					Continue with {LABELS[provider]}
				</button>
			{/each}
		</div>
	{/if}

	<p class="text-sm text-base-content/70">
		The timer works without an account. Your solves stay on this device until you log in.
	</p>
	<p class="text-sm text-base-content/70">
		By continuing you agree to the <a class="link" href={resolve('/terms')}>Terms</a> and the
		<a class="link" href={resolve('/privacy')}>Privacy notice</a>.
	</p>
</section>
