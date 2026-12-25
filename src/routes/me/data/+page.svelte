<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { startLogin, type LoginProvider } from '#lib/login.ts';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data, form } = $props();

	let now = $state(Date.now());
	let typed = $state('');
	const busy = new Busy();
	let loginFailed = $state(false);

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(t);
	});

	const fresh = $derived(data.fresh && now < data.freshUntil && !form?.stale);
	const matches = $derived(typed.trim().replace(/^@/, '').toLowerCase() === data.handle);

	const reLogin = () =>
		busy.run('login', async () => {
			const provider = data.providers[0] as LoginProvider | undefined;
			if (!provider) return;
			loginFailed = false;
			const leaving = await startLogin(provider, '/me/data');
			loginFailed = !leaving;
			return leaving;
		});
</script>

<svelte:head><title>Your data · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div>
		<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/me/settings')}>Settings</a></li>
				<li><span aria-current="page">Your data</span></li>
			</ul>
		</nav>
		<PageTitle />
		<p class="text-base-content/70">
			Download everything we keep about you, or delete your account.
		</p>
	</div>

	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">Download my data</h2>
			<p class="text-base-content/70">
				Your profile, login methods (no passwords or tokens), consents, solves with your comments,
				personal bests, WCA link, friends and friend settings, listings, reports you made and your
				data requests.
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
				{#if loginFailed}
					<div role="alert" class="alert alert-error">
						<span>Couldn't start the login. Check your connection and try again.</span>
					</div>
				{/if}
				<div>
					<button class="btn" onclick={reLogin} aria-busy={busy.current === 'login'}>
						{#if busy.current === 'login'}<span class="loading loading-sm loading-spinner"
							></span>{/if}
						Log in again to continue
					</button>
				</div>
			{:else}
				<form
					method="POST"
					action="?/delete"
					class="flex flex-col gap-3"
					use:enhance={busy.submit('delete', { reset: true })}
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
						<button class="btn btn-error" disabled={!matches} aria-busy={busy.current === 'delete'}>
							{#if busy.current === 'delete'}<span class="loading loading-sm loading-spinner"
								></span>{/if}
							Delete my account
						</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
</section>
