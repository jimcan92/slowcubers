<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { authClient } from '#lib/auth-client.ts';

	let { data, form } = $props();

	let now = $state(Date.now());
	let typed = $state('');
	let deleting = $state(false);
	let relogging = $state(false);

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(t);
	});

	const fresh = $derived(data.fresh && now < data.freshUntil && !form?.stale);
	const matches = $derived(typed.trim().replace(/^@/, '').toLowerCase() === data.handle);

	async function reLogin() {
		const provider = data.providers[0] as 'google' | 'facebook' | undefined;
		if (!provider) return;
		relogging = true;
		try {
			await authClient.signIn.social({ provider, callbackURL: '/me/data' });
		} finally {
			relogging = false;
		}
	}
</script>

<svelte:head><title>Your data · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 py-4">
	<div>
		<h1 class="text-2xl font-bold">Your data</h1>
		<p class="text-base-content/70">
			Download everything we keep about you, or delete your account.
		</p>
	</div>

	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Download my data</h2>
			<p class="text-base-content/70">
				Your profile, login methods (no passwords or tokens), consents, solves, personal bests, WCA
				link, listings, reports you made and your data requests.
			</p>
			<div class="flex flex-wrap gap-2">
				<a
					class="btn btn-primary"
					href={resolve('/me/data/export.json')}
					download
					data-testid="export-json"
				>
					Download JSON
				</a>
				<a class="btn btn-outline" href={resolve('/me/data/solves.csv')} download>Solves as CSV</a>
			</div>
		</div>
	</div>

	<div class="card border border-error/40 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title text-error">Delete account</h2>
			<p class="text-base-content/70">
				Your profile, solves, ranks and listings are hidden now and every device is logged out.
				After 7 days everything is erased. Log in within those 7 days to restore your account.
			</p>
			{#if form?.error}
				<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
			{/if}
			{#if !fresh}
				<p class="text-sm">For your safety, log in again before deleting your account.</p>
				<div>
					<button class="btn" onclick={reLogin} disabled={relogging}>
						{#if relogging}<span class="loading loading-sm loading-spinner"></span>{/if}
						Log in again to continue
					</button>
				</div>
			{:else}
				<form
					method="POST"
					action="?/delete"
					class="flex flex-col gap-3"
					use:enhance={() => {
						deleting = true;
						return async ({ update }) => {
							await update();
							deleting = false;
						};
					}}
				>
					<label class="fieldset">
						<span class="fieldset-legend">Type your handle <b>{data.handle}</b> to confirm</span>
						<input
							name="confirmHandle"
							class="input w-full"
							autocomplete="off"
							autocapitalize="none"
							spellcheck="false"
							bind:value={typed}
							required
						/>
					</label>
					<div>
						<button class="btn btn-error" disabled={!matches || deleting}>
							{#if deleting}<span class="loading loading-sm loading-spinner"></span>{/if}
							Delete my account
						</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
</section>
