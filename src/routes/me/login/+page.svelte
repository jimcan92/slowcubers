<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { PROVIDER_NAMES, startLogin, type LoginProvider } from '#lib/login.ts';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data } = $props();

	const nameOf = (provider: string) => PROVIDER_NAMES[provider as LoginProvider] ?? provider;

	let now = $state(Date.now());
	const dismissing = new Busy();
	/** Everything that changes how, or whether, this device is logged in. */
	const busy = new Busy();
	let accountError = $state<string | null>(null);
	let logOutFailed = $state(false);
	let confirmRevoke = $state(false);
	let revokeForm = $state<HTMLFormElement>();

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(t);
	});

	const fresh = $derived(data.fresh && now < data.freshUntil);
	const linked = $derived(new Set(data.accounts.map((a) => a.providerId)));
	const unlinkable = $derived(data.accounts.length > 1);

	const link = (provider: LoginProvider) =>
		busy.run(`link:${provider}`, async () => {
			accountError = null;
			try {
				const res = await authClient.linkSocial({
					provider,
					callbackURL: '/me/login',
					errorCallbackURL: '/me/login?error=link_failed'
				});
				if (!res.error && res.data?.url) return true;
				accountError = res.error?.message ?? `Couldn't link ${nameOf(provider)}.`;
			} catch {
				accountError = `Couldn't reach ${nameOf(provider)}. Try again.`;
			}
		});

	const unlink = (accountId: string, provider: string) =>
		busy.run(`unlink:${accountId}`, async () => {
			accountError = null;
			try {
				const res = await authClient.unlinkAccount({ accountId });
				if (res.error) {
					accountError =
						res.error.code === 'SESSION_NOT_FRESH'
							? 'Log in again to unlink an account.'
							: (res.error.message ?? `Couldn't unlink ${nameOf(provider)}.`);
				}
				await invalidateAll();
			} catch {
				accountError = `Couldn't unlink ${nameOf(provider)}. Try again.`;
			}
		});

	const reLogin = () =>
		busy.run('login', async () => {
			const provider = (data.accounts[0]?.providerId ?? data.providers[0]) as
				LoginProvider | undefined;
			if (!provider) return;
			accountError = null;
			const leaving = await startLogin(provider, '/me/login');
			if (!leaving) accountError = `Couldn't reach ${nameOf(provider)}. Try again.`;
			return leaving;
		});

	const logOut = () =>
		busy.run('logout', async () => {
			logOutFailed = false;
			try {
				const res = await authClient.signOut();
				if (!res.error) {
					// A full load, so nothing of the member stays in memory or on screen.
					location.assign(resolve('/'));
					return true;
				}
			} catch {
				// Offline, or the server is down.
			}
			logOutFailed = true;
		});

	const logOutEverywhere = () =>
		busy.run('revoke', async () => {
			revokeForm?.requestSubmit();
			return true;
		});

	const linkError = $derived(
		page.url.searchParams.get('error')
			? 'That account could not be linked. It may already belong to another SlowCubers user.'
			: null
	);
</script>

{#snippet spinner(show: boolean)}
	{#if show}<span class="loading loading-sm loading-spinner"></span>{/if}
{/snippet}

<svelte:head><title>Login · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div class="max-lg:hidden">
		<nav class="breadcrumbs" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/more')}>More</a></li>
				<li><span aria-current="page">Login</span></li>
			</ul>
		</nav>
		<PageTitle />
	</div>

	{#if data.profile.notice === 'fb_removed'}
		<div role="status" class="alert alert-info" data-testid="fb-removed-notice">
			<span>
				We removed your Facebook link at Facebook's request. Your account and solves are safe.
			</span>
			<form method="POST" action="?/dismissNotice" use:enhance={dismissing.submit('notice')}>
				<button class="btn btn-sm" aria-busy={!!dismissing.current}>
					{@render spinner(!!dismissing.current)}OK
				</button>
			</form>
		</div>
	{/if}

	<!-- Linked accounts -->
	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Login methods</h2>
			{#if accountError || linkError}
				<div role="alert" class="alert alert-error">
					<span>{accountError ?? linkError}</span>
				</div>
			{/if}
			<ul class="flex flex-col gap-2">
				{#each data.accounts as a (a.id)}
					<li class="flex items-center justify-between gap-3 rounded-box bg-base-200 p-3">
						<div>
							<p class="font-medium">{nameOf(a.providerId)}</p>
							<p class="text-sm text-base-content/70">
								Linked {new Date(a.createdAt).toLocaleDateString()}
							</p>
						</div>
						{#if !unlinkable}
							<span class="text-sm text-base-content/60">Your only login</span>
						{:else if fresh}
							<button
								class="btn btn-sm btn-outline btn-error"
								aria-busy={busy.current === `unlink:${a.id}`}
								onclick={() => unlink(a.id, a.providerId)}
							>
								{@render spinner(busy.current === `unlink:${a.id}`)}Unlink
							</button>
						{/if}
					</li>
				{/each}
			</ul>
			{#if unlinkable && !fresh}
				<div class="flex flex-wrap items-center gap-3 text-sm">
					<span class="text-base-content/70">Log in again to unlink an account.</span>
					<button class="btn btn-sm" aria-busy={busy.current === 'login'} onclick={reLogin}>
						{@render spinner(busy.current === 'login')}Log in again
					</button>
				</div>
			{/if}
			<div class="flex flex-wrap gap-2">
				{#each data.providers.filter((p) => !linked.has(p)) as p (p)}
					<button
						class="btn btn-outline"
						aria-busy={busy.current === `link:${p}`}
						onclick={() => link(p)}
					>
						{@render spinner(busy.current === `link:${p}`)}Link {nameOf(p)}
					</button>
				{/each}
			</div>
		</div>
	</div>

	<!-- Sessions -->
	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Log out</h2>
			<p class="text-base-content/70">
				Log out on this device, or on every phone and computer you use SlowCubers on.
			</p>
			{#if logOutFailed}
				<div role="alert" class="alert alert-error">
					<span>Couldn't log out. Check your connection and try again.</span>
				</div>
			{/if}
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn btn-primary"
					aria-busy={busy.current === 'logout'}
					onclick={logOut}
				>
					{@render spinner(busy.current === 'logout')}Log out
				</button>
				<form method="POST" action="?/revokeAll" bind:this={revokeForm}>
					<button
						type="button"
						class="btn btn-outline"
						aria-busy={busy.current === 'revoke'}
						onclick={() => busy.current === null && (confirmRevoke = true)}
					>
						{@render spinner(busy.current === 'revoke')}Log out of all devices
					</button>
				</form>
			</div>
		</div>
	</div>
</section>

<ConfirmDialog
	bind:open={confirmRevoke}
	title="Log out everywhere?"
	message="You will need to log in again on every device."
	confirmLabel="Log out everywhere"
	onconfirm={logOutEverywhere}
/>
