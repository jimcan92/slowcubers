<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import AccountsSoon from '#lib/components/AccountsSoon.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { safeNext } from '#lib/next.ts';
	import { PROVIDER_NAMES, startLogin, type LoginProvider } from '#lib/login.ts';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data } = $props();

	const busy = new Busy();
	let failed = $state<LoginProvider | null>(null);

	const urlError = $derived(page.url.searchParams.get('error'));
	const urlMessage = $derived(
		!urlError
			? null
			: urlError === 'account_not_linked'
				? "There's already an account with this email. Log in with Google, then link Facebook in Login under More."
				: 'Login failed. Try again.'
	);

	const signIn = (provider: LoginProvider) =>
		busy.run(provider, async () => {
			failed = null;
			const leaving = await startLogin(
				provider,
				safeNext(page.url.searchParams.get('next')) ?? '/'
			);
			if (!leaving) failed = provider;
			return leaving;
		});
</script>

<svelte:head><title>Log in · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-sm flex-col gap-5 lg:py-4">
	<div>
		<PageTitle />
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
				<span>Couldn't reach {PROVIDER_NAMES[failed]}. Check your connection and try again.</span>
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
					aria-busy={busy.current === provider}
					onclick={() => signIn(provider)}
				>
					{#if busy.current === provider}<span class="loading loading-sm loading-spinner"
						></span>{/if}
					Continue with {PROVIDER_NAMES[provider]}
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
	<div class="border-t border-base-300 pt-4 lg:hidden"><LegalLinks /></div>
</section>
