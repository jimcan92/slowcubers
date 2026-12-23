<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import { startLogin, type LoginProvider } from '#lib/login.ts';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data, form } = $props();

	let now = $state(Date.now());
	const busy = new Busy();
	let loginFailed = $state(false);

	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(t);
	});

	const fresh = $derived(
		data.fresh && now < data.freshUntil && !(form?.action === 'unlink' && form?.stale)
	);

	const MESSAGES: Record<string, { kind: 'success' | 'info' | 'warning' | 'error'; text: string }> =
		{
			no_wca_id: {
				kind: 'info',
				text: "Your WCA account doesn't have a WCA ID yet. If you have competed, claim it on the WCA site first."
			},
			taken: {
				kind: 'warning',
				text: 'This WCA ID is already claimed by another account. If it is yours, file a dispute.'
			},
			has_other: { kind: 'warning', text: 'One WCA ID per account. Unlink the old one first.' },
			unreachable: {
				kind: 'error',
				text: "We can't reach the WCA right now. Please try again later."
			},
			expired: {
				kind: 'warning',
				text: 'That WCA login took too long or was started in another tab. Please try again.'
			},
			not_configured: {
				kind: 'info',
				text: 'WCA claiming is not set up yet. Please check back soon.'
			},
			too_many: { kind: 'warning', text: 'Too many tries. Wait a few minutes and try again.' }
		};

	const NOTICES: Record<string, string> = {
		wca_revoked:
			'A moderator moved your WCA ID link to another account after a dispute: that person proved it with a WCA login.',
		wca_dispute_upheld: 'Your WCA dispute was upheld. The WCA ID is now linked to your account.',
		wca_dispute_rejected: 'Your WCA dispute was not upheld.'
	};

	const message = $derived(
		data.result && data.result !== 'claimed' && data.result !== 'already_yours'
			? MESSAGES[data.result]
			: null
	);

	const reLogin = () =>
		busy.run('login', async () => {
			const provider = data.providers[0] as LoginProvider | undefined;
			if (!provider) return;
			loginFailed = false;
			const leaving = await startLogin(provider, '/me/wca');
			loginFailed = !leaving;
			return leaving;
		});
</script>

<svelte:head><title>WCA ID · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-2xl flex-col gap-6 lg:py-4">
	<div>
		<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/me/settings')}>Settings</a></li>
				<li><span aria-current="page">WCA ID</span></li>
			</ul>
		</nav>
		<PageTitle />
		<p class="text-base-content/70">
			Link your official World Cube Association results to your SlowCubers profile.
		</p>
	</div>

	{#if data.notice}
		<div role="status" class="alert alert-info" data-testid="wca-notice">
			<span>{NOTICES[data.notice]}</span>
			<form method="POST" action="?/dismissNotice" use:enhance>
				<button class="btn btn-sm btn-ghost">Dismiss</button>
			</form>
		</div>
	{/if}

	{#if message}
		<div role="alert" class="alert alert-{message.kind}" data-testid="wca-result">
			<span>{message.text}</span>
		</div>
	{/if}

	{#if data.link}
		<div class="card border border-base-300 bg-base-100">
			<div class="card-body gap-4">
				{#if data.result === 'claimed' || data.result === 'already_yours'}
					<div role="status" class="alert alert-success" data-testid="wca-claimed">
						<BadgeCheckIcon class="size-5" aria-hidden="true" />
						<span>Claimed {data.link.wcaId} ✓</span>
					</div>
				{/if}
				<div class="flex flex-wrap items-center gap-3">
					<span class="badge badge-primary gap-1">
						<BadgeCheckIcon class="size-4" aria-hidden="true" />Verified WCA
					</span>
					<a
						class="link font-mono text-lg"
						href={data.link.url}
						target="_blank"
						rel="noopener noreferrer"
						data-testid="wca-id"
					>
						{data.link.wcaId}<ExternalLinkIcon class="ml-1 inline size-4" aria-hidden="true" />
					</a>
				</div>

				{#if data.official?.missingSince}
					<div role="alert" class="alert alert-warning" data-testid="wca-reclaim">
						<span>
							This WCA ID is no longer in the WCA results export (it may have been merged or
							changed). Unlink it and claim your current WCA ID.
						</span>
					</div>
				{/if}

				{#if data.official && data.official.results.length > 0}
					<div class="overflow-x-auto rounded-box border border-base-300">
						<table class="table" data-testid="wca-official">
							<caption class="sr-only">Official personal bests</caption>
							<thead>
								<tr>
									<th>Event</th>
									<th class="text-right">Single</th>
									<th class="text-right">Average</th>
									{#if data.official.ph}<th class="text-right">PH rank</th>{/if}
								</tr>
							</thead>
							<tbody>
								{#each data.official.results as r (r.eventId)}
									<tr>
										<td>{r.eventName}</td>
										<td class="text-right font-mono">{r.single ?? '—'}</td>
										<td class="text-right font-mono">{r.average ?? '—'}</td>
										{#if data.official.ph}
											<td class="text-right">{r.rankSingle ?? '—'} / {r.rankAverage ?? '—'}</td>
										{/if}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					{#if data.attribution}
						<p class="text-xs text-base-content/60" data-testid="wca-attribution">
							{data.attribution}
						</p>
					{/if}
				{:else if !data.official?.missingSince}
					<p class="text-base-content/70" data-testid="wca-pending">
						Your official results will appear after the next import.
					</p>
				{/if}
			</div>
		</div>
	{:else}
		<div class="card border border-base-300 bg-base-100">
			<div class="card-body gap-3">
				<h2 class="card-title">Claim my WCA ID</h2>
				<p class="text-base-content/70">
					You will log in at worldcubeassociation.org. We only take your WCA ID, name and country.
					We never see your WCA password and keep no WCA login token.
				</p>
				<div>
					{#if data.configured}
						<a class="btn btn-primary" href={resolve('/me/wca/claim')} data-sveltekit-reload>
							Claim my WCA ID
						</a>
					{:else}
						<button class="btn" disabled>Claim my WCA ID</button>
						<p class="mt-2 text-sm text-base-content/60">WCA claiming is not set up yet.</p>
					{/if}
				</div>
			</div>
		</div>
	{/if}

	{#if data.dispute && !data.link}
		<div class="card border border-warning/50 bg-base-100" data-testid="wca-dispute">
			<div class="card-body gap-3">
				<h2 class="card-title">Dispute {data.dispute.wcaId}</h2>
				<p class="text-base-content/70">
					You just logged in to WCA as {data.dispute.wcaId}. Tell the moderators why this ID is
					yours. The other account keeps it until a moderator decides.
				</p>
				{#if form?.action === 'dispute' && form?.error}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}
				<form
					method="POST"
					action="?/dispute"
					class="flex flex-col gap-3"
					use:enhance={busy.submit('dispute', { reset: true })}
				>
					<label class="fieldset">
						<span class="fieldset-legend">Reason</span>
						<select name="reason" class="select w-full" required>
							<option value="mine">It's my WCA ID</option>
							<option value="impersonation">Someone is pretending to be me</option>
						</select>
					</label>
					<label class="fieldset">
						<span class="fieldset-legend">Note for the moderators</span>
						<textarea
							name="note"
							class="textarea w-full"
							rows="3"
							minlength="10"
							maxlength="500"
							required></textarea>
						{#if form?.action === 'dispute' && form?.errors?.note}
							<span class="text-sm text-error">{form.errors.note}</span>
						{/if}
					</label>
					<div>
						<button class="btn btn-warning" aria-busy={busy.current === 'dispute'}>
							{#if busy.current === 'dispute'}<span class="loading loading-sm loading-spinner"
								></span>{/if} File dispute
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}

	{#if form?.action === 'dispute' && form?.filed}
		<!-- The proof cookie is used up on success, so the dispute card is gone after the reload. -->
		<div role="status" class="alert alert-success" data-testid="wca-dispute-filed">
			<span>Dispute sent. A moderator will review it and you will get a notice.</span>
		</div>
	{/if}

	{#if data.link}
		<div class="card border border-base-300 bg-base-100">
			<div class="card-body gap-3">
				<h2 class="card-title">Privacy</h2>
				<form method="POST" action="?/hide" use:enhance class="flex flex-col gap-2">
					<label class="flex cursor-pointer items-start gap-3">
						<input
							type="checkbox"
							name="hideWcaId"
							class="toggle"
							checked={data.hideWcaId}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
						/>
						<span>Hide my WCA ID on my profile</span>
					</label>
					<noscript><button class="btn btn-sm">Save</button></noscript>
				</form>
			</div>
		</div>

		<div class="card border border-error/40 bg-base-100">
			<div class="card-body gap-3">
				<h2 class="card-title">Unlink</h2>
				<p class="text-base-content/70">
					The badge and official results leave your profile right away. You can claim again any
					time.
				</p>
				{#if form?.action === 'unlink' && form?.error}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}
				{#if !fresh}
					<p class="text-sm">For your safety, log in again before unlinking.</p>
					{#if loginFailed}
						<div role="alert" class="alert alert-error">
							<span>Couldn't start the login. Check your connection and try again.</span>
						</div>
					{/if}
					<div>
						<button class="btn" onclick={reLogin} aria-busy={busy.current === 'login'}>
							{#if busy.current === 'login'}<span class="loading loading-sm loading-spinner"
								></span>{/if} Log in again
						</button>
					</div>
				{:else}
					<form
						method="POST"
						action="?/unlink"
						class="flex flex-col gap-3"
						use:enhance={busy.submit('unlink', { reset: true })}
					>
						<label class="flex cursor-pointer items-start gap-3">
							<input type="checkbox" name="confirm" class="checkbox" required />
							<span>Unlink {data.link.wcaId} from my account</span>
						</label>
						<div>
							<button class="btn btn-outline btn-error" aria-busy={busy.current === 'unlink'}>
								{#if busy.current === 'unlink'}<span class="loading loading-sm loading-spinner"
									></span>{/if} Unlink
							</button>
						</div>
					</form>
				{/if}
			</div>
		</div>
	{/if}

	{#if form?.action === 'unlink' && form?.unlinked}
		<div role="status" class="alert alert-success" data-testid="wca-unlinked">
			<span>Unlinked {form.unlinked}.</span>
		</div>
	{/if}
</section>
