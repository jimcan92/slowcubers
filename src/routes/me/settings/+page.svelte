<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import PlacePicker from '#lib/geo/PlacePicker.svelte';
	import { PROVIDER_NAMES, startLogin, type LoginProvider } from '#lib/login.ts';
	import { Busy } from '#lib/states/busy.svelte.ts';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import { SYSTEM, THEMES, theme as themeState } from '#lib/states/theme.svelte.ts';

	let { data, form } = $props();

	const nameOf = (provider: string) => PROVIDER_NAMES[provider as LoginProvider] ?? provider;

	const errors = $derived<Record<string, string | undefined>>(
		(form && 'errors' in form ? form.errors : undefined) ?? {}
	);
	const savedAction = $derived(form && 'saved' in form && form.saved ? form.action : null);

	// svelte-ignore state_referenced_locally
	let country = $state(data.profile.countryCode);
	// svelte-ignore state_referenced_locally
	let showSchool = $state(data.profile.showSchool);
	// svelte-ignore state_referenced_locally
	let displayName = $state(data.profile.displayName);
	// svelte-ignore state_referenced_locally
	let themePref = $state(data.profile.theme);
	let now = $state(Date.now());
	// One per form, so saving one never swallows a click on another.
	const saving = {
		notice: new Busy(),
		profile: new Busy(),
		privacy: new Busy(),
		theme: new Busy()
	};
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
					callbackURL: '/me/settings',
					errorCallbackURL: '/me/settings?error=link_failed'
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
			const leaving = await startLogin(provider, '/me/settings');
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

<svelte:head><title>Settings · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4 lg:max-w-none">
	<div>
		<PageTitle />
		<p class="flex flex-wrap items-center gap-x-3 text-base-content/70">
			<span>@{data.profile.handle}</span>
			<a class="link" href={resolve('/u/[handle]', { handle: data.profile.handle })}>
				View public profile
			</a>
		</p>
	</div>

	{#if data.profile.notice === 'fb_removed'}
		<div role="status" class="alert alert-info" data-testid="fb-removed-notice">
			<span>
				We removed your Facebook link at Facebook's request. Your account and solves are safe.
			</span>
			<form method="POST" action="?/dismissNotice" use:enhance={saving.notice.submit('notice')}>
				<button class="btn btn-sm" aria-busy={!!saving.notice.current}>
					{@render spinner(!!saving.notice.current)}OK
				</button>
			</form>
		</div>
	{/if}

	<div class="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-6">
		<div class="flex min-w-0 flex-col gap-8 lg:gap-6">
			<!-- Profile -->
			<form
				method="POST"
				action="?/profile"
				class="card border border-base-300 bg-base-100"
				use:enhance={saving.profile.submit('profile')}
			>
				<div class="card-body gap-3">
					<h2 class="card-title">Profile</h2>
					<label class="fieldset">
						<span class="fieldset-legend">Display name</span>
						<input
							name="displayName"
							class="input w-full"
							class:input-error={errors.displayName}
							required
							minlength="2"
							maxlength="40"
							bind:value={displayName}
						/>
						{#if errors.displayName}<span class="label whitespace-normal text-error">
								{errors.displayName}
							</span>{/if}
					</label>
					<label class="fieldset">
						<span class="fieldset-legend">Country</span>
						<select name="country" class="select w-full" bind:value={country}>
							{#each data.countries as c (c.code)}
								<option value={c.code}>{c.name}</option>
							{/each}
						</select>
					</label>
					{#if country === 'PH'}
						<PlacePicker
							regions={data.place.regions}
							selection={data.place.selection}
							level1={data.place.level1}
							level2={data.place.level2}
							{errors}
						/>
					{/if}
					<div class="card-actions items-center justify-end">
						{#if savedAction === 'profile'}<span role="status" class="text-sm text-success">
								Saved
							</span>{/if}
						<button class="btn btn-primary" aria-busy={!!saving.profile.current}>
							{@render spinner(!!saving.profile.current)}Save profile
						</button>
					</div>
				</div>
			</form>

			<!-- Privacy -->
			<form
				method="POST"
				action="?/privacy"
				class="card border border-base-300 bg-base-100"
				use:enhance={saving.privacy.submit('privacy')}
			>
				<div class="card-body gap-3">
					<h2 class="card-title">Privacy</h2>
					<label class="flex cursor-pointer items-start justify-between gap-3">
						<span>Show my school on my profile and in school ranks</span>
						<input
							type="checkbox"
							name="showSchool"
							class="toggle toggle-primary"
							bind:checked={showSchool}
							data-testid="show-school"
						/>
					</label>
					{#if data.profile.minor && showSchool}
						<label class="flex cursor-pointer items-start gap-3">
							<input type="checkbox" name="guardian" class="checkbox checkbox-primary" required />
							<span>My parent or guardian knows I am showing my school.</span>
						</label>
						{#if errors.guardian}<span class="text-sm text-error">{errors.guardian}</span>{/if}
					{/if}
					<label class="flex cursor-pointer items-start justify-between gap-3">
						<span>Hide my WCA ID from my profile</span>
						<input
							type="checkbox"
							name="hideWcaId"
							class="toggle toggle-primary"
							checked={data.profile.hideWcaId}
							data-testid="hide-wca"
						/>
					</label>
					<div class="card-actions items-center justify-end">
						{#if savedAction === 'privacy'}<span role="status" class="text-sm text-success">
								Saved
							</span>{/if}
						<button class="btn btn-primary" aria-busy={!!saving.privacy.current}>
							{@render spinner(!!saving.privacy.current)}Save privacy
						</button>
					</div>
				</div>
			</form>

			<div class="card border border-base-300 bg-base-100">
				<div class="card-body gap-3">
					<h2 class="card-title">Friends</h2>
					<p class="text-base-content/70">
						Add friends and choose what they can see. Nothing is shared until you choose.
					</p>
					<div class="card-actions justify-end">
						<a class="btn btn-outline" href={resolve('/friends')}>Friends and sharing</a>
					</div>
				</div>
			</div>

			<!-- Theme -->
			<form
				method="POST"
				action="?/theme"
				class="card border border-base-300 bg-base-100"
				use:enhance={saving.theme.submit('theme', {
					onsuccess: (formData) => themeState.set(String(formData.get('theme') ?? SYSTEM))
				})}
			>
				<div class="card-body gap-3">
					<h2 id="theme-title" class="card-title">Theme</h2>
					<select
						name="theme"
						class="select w-full"
						aria-labelledby="theme-title"
						bind:value={themePref}
					>
						<option value={SYSTEM}>System</option>
						{#each THEMES as t (t.id)}
							<option value={t.id}>{t.label}</option>
						{/each}
					</select>
					<div class="card-actions items-center justify-end">
						{#if savedAction === 'theme'}<span role="status" class="text-sm text-success">
								Saved
							</span>{/if}
						<button class="btn btn-primary" aria-busy={!!saving.theme.current}>
							{@render spinner(!!saving.theme.current)}Save theme
						</button>
					</div>
				</div>
			</form>
		</div>

		<div class="flex min-w-0 flex-col gap-8 lg:gap-6">
			<div class="card border border-base-300 bg-base-100" data-testid="wca-card">
				<div class="card-body gap-3">
					<h2 class="card-title">WCA ID</h2>
					{#if data.wcaId}
						<div class="flex flex-wrap items-center justify-between gap-3">
							<span class="flex items-center gap-2">
								<BadgeCheckIcon class="size-5 text-primary" aria-hidden="true" />
								<span class="font-mono">{data.wcaId}</span>
								<span class="sr-only">verified</span>
							</span>
							<a class="btn btn-outline" href={resolve('/me/wca')} aria-label="Manage WCA ID">
								Manage
							</a>
						</div>
					{:else if data.features.wca}
						<p class="text-base-content/70">
							Show your official World Cube Association results on your profile.
						</p>
						<div class="card-actions justify-end">
							<a class="btn btn-primary" href={resolve('/me/wca')}>Claim my WCA ID</a>
						</div>
					{:else}
						<p class="text-base-content/70">WCA claiming is not set up yet.</p>
					{/if}
				</div>
			</div>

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

			<div class="card border border-base-300 bg-base-100">
				<div class="card-body gap-3">
					<h2 class="card-title">Your data</h2>
					<p class="text-base-content/70">
						Download everything we keep about you, or delete your account.
					</p>
					<div class="card-actions justify-end">
						<a class="btn btn-outline" href={resolve('/me/data')}>Download or delete</a>
					</div>
				</div>
			</div>

			{#if data.admin}
				<div class="card border border-base-300 bg-base-100">
					<div class="card-body gap-3">
						<h2 class="card-title">Admin</h2>
						<p class="text-base-content/70">See how many people use SlowCubers.</p>
						<div class="card-actions justify-end">
							<a class="btn btn-outline" href={resolve('/admin')}>App usage</a>
						</div>
					</div>
				</div>
			{/if}

			{#if pwa.install}
				<div class="card border border-base-300 bg-base-100">
					<div class="card-body"><InstallApp /></div>
				</div>
			{/if}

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

			<div class="card border border-base-300 bg-base-100 lg:hidden" data-testid="about">
				<div class="card-body gap-3">
					<h2 class="card-title">About</h2>
					<LegalLinks />
				</div>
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
