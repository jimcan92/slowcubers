<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import PlacePicker from '#lib/geo/PlacePicker.svelte';
	import { SYSTEM, THEMES, theme as themeState } from '#lib/states/theme.svelte.ts';

	let { data, form } = $props();

	type Provider = 'google' | 'facebook';
	const LABELS: Record<string, string> = { google: 'Google', facebook: 'Facebook' };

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
	let busy = $state<string | null>(null);
	let accountError = $state<string | null>(null);
	let confirmRevoke = $state(false);
	let revokeForm = $state<HTMLFormElement>();

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(t);
	});

	const fresh = $derived(data.fresh && now < data.freshUntil);
	const linked = $derived(new Set(data.accounts.map((a) => a.providerId)));
	const unlinkable = $derived(data.accounts.length > 1);

	async function link(provider: Provider) {
		busy = `link:${provider}`;
		accountError = null;
		try {
			const res = await authClient.linkSocial({
				provider,
				callbackURL: '/me/settings',
				errorCallbackURL: '/me/settings?error=link_failed'
			});
			if (res?.error) accountError = res.error.message ?? `Couldn't link ${LABELS[provider]}.`;
		} catch {
			accountError = `Couldn't reach ${LABELS[provider]}. Try again.`;
		} finally {
			busy = null;
		}
	}

	async function unlink(accountId: string, provider: string) {
		busy = `unlink:${accountId}`;
		accountError = null;
		try {
			const res = await authClient.unlinkAccount({ accountId });
			if (res?.error) {
				accountError =
					res.error.code === 'SESSION_NOT_FRESH'
						? 'Log in again to unlink an account.'
						: (res.error.message ?? `Couldn't unlink ${LABELS[provider] ?? provider}.`);
			}
			await invalidateAll();
		} finally {
			busy = null;
		}
	}

	async function reLogin() {
		const provider = (data.accounts[0]?.providerId ?? data.providers[0]) as Provider | undefined;
		if (!provider) return;
		busy = 'relogin';
		try {
			await authClient.signIn.social({ provider, callbackURL: '/me/settings' });
		} finally {
			busy = null;
		}
	}

	const linkError = $derived(
		page.url.searchParams.get('error')
			? 'That account could not be linked. It may already belong to another SlowCubers user.'
			: null
	);
</script>

<svelte:head><title>Settings · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 py-4">
	<div>
		<h1 class="text-2xl font-bold">Settings</h1>
		<p class="text-base-content/70">@{data.profile.handle}</p>
	</div>

	{#if data.profile.notice === 'fb_removed'}
		<div role="status" class="alert alert-info" data-testid="fb-removed-notice">
			<span>
				We removed your Facebook link at Facebook's request. Your account and solves are safe.
			</span>
			<form method="POST" action="?/dismissNotice" use:enhance>
				<button class="btn btn-sm">OK</button>
			</form>
		</div>
	{/if}

	<!-- Profile -->
	<form
		method="POST"
		action="?/profile"
		class="card border border-base-300 bg-base-100"
		use:enhance={() =>
			async ({ update }) => {
				await update({ reset: false });
			}}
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
				{#if errors.displayName}<span class="label text-error">{errors.displayName}</span>{/if}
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
				<button class="btn btn-primary">Save profile</button>
			</div>
		</div>
	</form>

	<!-- Privacy -->
	<form
		method="POST"
		action="?/privacy"
		class="card border border-base-300 bg-base-100"
		use:enhance={() =>
			async ({ update }) => {
				await update({ reset: false });
			}}
	>
		<div class="card-body gap-3">
			<h2 class="card-title">Privacy</h2>
			<label class="label cursor-pointer justify-between gap-3 text-base-content">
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
				<label class="label cursor-pointer items-start gap-3 text-base-content">
					<input type="checkbox" name="guardian" class="checkbox checkbox-primary" required />
					<span>My parent or guardian knows I am showing my school.</span>
				</label>
				{#if errors.guardian}<span class="text-sm text-error">{errors.guardian}</span>{/if}
			{/if}
			<label class="label cursor-pointer justify-between gap-3 text-base-content">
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
				<button class="btn btn-primary">Save privacy</button>
			</div>
		</div>
	</form>

	<!-- Theme -->
	<form
		method="POST"
		action="?/theme"
		class="card border border-base-300 bg-base-100"
		use:enhance={({ formData }) => {
			const id = String(formData.get('theme') ?? SYSTEM);
			return async ({ result, update }) => {
				if (result.type === 'success') themeState.set(id);
				await update({ reset: false });
			};
		}}
	>
		<div class="card-body gap-3">
			<h2 class="card-title">Theme</h2>
			<label class="fieldset">
				<span class="fieldset-legend">Theme</span>
				<select name="theme" class="select w-full" bind:value={themePref}>
					<option value={SYSTEM}>System</option>
					{#each THEMES as t (t.id)}
						<option value={t.id}>{t.label}</option>
					{/each}
				</select>
			</label>
			<div class="card-actions items-center justify-end">
				{#if savedAction === 'theme'}<span role="status" class="text-sm text-success">
						Saved
					</span>{/if}
				<button class="btn btn-primary">Save theme</button>
			</div>
		</div>
	</form>

	<!-- Linked accounts -->
	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Login methods</h2>
			{#if accountError || linkError}
				<div role="alert" class="alert alert-error"><span>{accountError ?? linkError}</span></div>
			{/if}
			<ul class="flex flex-col gap-2">
				{#each data.accounts as a (a.id)}
					<li class="flex items-center justify-between gap-3 rounded-box bg-base-200 p-3">
						<div>
							<p class="font-medium">{LABELS[a.providerId] ?? a.providerId}</p>
							<p class="text-sm text-base-content/70">
								Linked {new Date(a.createdAt).toLocaleDateString()}
							</p>
						</div>
						{#if !unlinkable}
							<span class="text-sm text-base-content/60">Your only login</span>
						{:else if fresh}
							<button
								class="btn btn-sm btn-outline btn-error"
								disabled={busy !== null}
								onclick={() => unlink(a.id, a.providerId)}
							>
								Unlink
							</button>
						{/if}
					</li>
				{/each}
			</ul>
			{#if unlinkable && !fresh}
				<div class="flex flex-wrap items-center gap-3 text-sm">
					<span class="text-base-content/70">Log in again to unlink an account.</span>
					<button class="btn btn-sm" disabled={busy !== null} onclick={reLogin}>
						Log in again
					</button>
				</div>
			{/if}
			<div class="flex flex-wrap gap-2">
				{#each data.providers.filter((p) => !linked.has(p)) as p (p)}
					<button
						class="btn btn-outline"
						disabled={busy !== null}
						onclick={() => link(p as Provider)}
					>
						Link {LABELS[p]}
					</button>
				{/each}
			</div>
		</div>
	</div>

	<!-- Sessions -->
	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Devices</h2>
			<p class="text-base-content/70">
				Log out of SlowCubers on every phone and computer, including this one.
			</p>
			<form method="POST" action="?/revokeAll" bind:this={revokeForm}>
				<button type="button" class="btn btn-outline" onclick={() => (confirmRevoke = true)}>
					Log out of all devices
				</button>
			</form>
		</div>
	</div>
</section>

<ConfirmDialog
	bind:open={confirmRevoke}
	title="Log out everywhere?"
	message="You will need to log in again on every device."
	confirmLabel="Log out everywhere"
	onconfirm={() => revokeForm?.requestSubmit()}
/>
