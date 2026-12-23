<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import Share2Icon from '@lucide/svelte/icons/share-2';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { Busy } from '#lib/states/busy.svelte.ts';
	import { friendRequests } from '#lib/states/friends.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';

	let { data, form } = $props();

	const busy = new Busy();
	/** These answer beside their own button; the rest in a toast, as their row may be gone. */
	const INLINE = ['add', 'sharing', 'acceptFrom', 'blockHandle'];
	const answer = (section: string) => (form?.section === section ? form : null);
	type Reply = ReturnType<typeof answer>;
	const said = $derived(answer('add'));
	const blockSaid = $derived(answer('blockHandle'));

	$effect(() => {
		if (!form || INLINE.includes(form.section)) return;
		const [text, kind] =
			'error' in form ? [form.error, 'error' as const] : [form.message, 'success' as const];
		// Showing one reads the list of toasts, which must not run this again.
		untrack(() => toasts.show(text ?? '', { kind }));
	});

	$effect(() => {
		if (data.user) friendRequests.set(data.user.id, data.received.length);
	});

	let canShare = $state(false);
	onMount(() => {
		canShare = 'share' in navigator;
	});

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(data.link);
			toasts.show('Link copied', { kind: 'success' });
		} catch {
			toasts.show('Could not copy. Select the link and copy it yourself.', { kind: 'error' });
		}
	}

	async function shareLink() {
		try {
			await navigator.share({ title: 'Be my friend on SlowCubers', url: data.link });
		} catch {
			// Closed without sharing.
		}
	}

	let confirming = $state(false);
	let question = $state({ title: '', message: '', label: '' });
	let waiting: HTMLFormElement | null = null;

	function ask(e: MouseEvent & { currentTarget: HTMLButtonElement }, q: typeof question) {
		if (busy.current !== null) return;
		waiting = e.currentTarget.form;
		question = q;
		confirming = true;
	}

	const day = (d: Date) => new Date(d).toLocaleDateString();

	const SHARING = [
		{
			name: 'bests',
			label: 'My best times',
			help: "Your best single, Ao5 and Ao12 in each event, also in your friends' Friends ranking. New best times show right away. Your public profile shows best times either way."
		},
		{
			name: 'activity',
			label: 'My activity',
			help: 'How many solves you did in the 7 days up to yesterday, and the events with a new best in the 30 days up to yesterday.'
		},
		{
			name: 'solves',
			label: 'My solves',
			help: 'Your latest 100 solves in each event, up to yesterday: time, penalty and day.'
		}
	] as const;
</script>

<svelte:head><title>Friends · SlowCubers</title></svelte:head>

{#snippet spinner(key: string)}
	{#if busy.current === key}<span class="loading loading-sm loading-spinner"></span>{/if}
{/snippet}

{#snippet who(person: { handle: string; displayName: string }, note?: string, link = false)}
	<div class="min-w-0 flex-1 basis-40">
		{#if link}
			<a
				class="link font-medium break-words"
				href={resolve('/friends/[handle]', { handle: person.handle })}
			>
				{person.displayName}
			</a>
		{:else}
			<p class="font-medium break-words">{person.displayName}</p>
		{/if}
		<p class="text-sm break-words text-base-content/70">
			@{person.handle}{#if note}, {note}{/if}
		</p>
	</div>
{/snippet}

{#snippet act(
	name: string,
	label: string,
	handle: string,
	style = '',
	confirm?: { title: string; message: string; label: string }
)}
	{@const key = `${name}:${handle}`}
	<form method="POST" action="?/{name}" use:enhance={busy.submit(key)}>
		<input type="hidden" name="handle" value={handle} />
		<button
			type={confirm ? 'button' : 'submit'}
			class={['btn btn-sm', style]}
			aria-label="{label} @{handle}"
			aria-busy={busy.current === key}
			onclick={confirm && ((e) => ask(e, confirm))}
		>
			{@render spinner(key)}{label}
		</button>
	</form>
{/snippet}

{#snippet handleField(id: string, reply: Reply)}
	{@const error = reply && 'error' in reply ? reply.error : undefined}
	<div class="fieldset">
		<label for={id} class="fieldset-legend">Their exact handle</label>
		<div class={['input w-full', error && 'input-error']}>
			<span class="text-base-content/60" aria-hidden="true">@</span>
			<input
				{id}
				name="handle"
				required
				maxlength="21"
				autocapitalize="none"
				autocomplete="off"
				spellcheck="false"
				value={error && reply && 'handle' in reply ? reply.handle : ''}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? `${id}-error` : undefined}
			/>
		</div>
		{#if error}
			<span id="{id}-error" role="alert" class="label whitespace-normal text-error">{error}</span>
		{/if}
	</div>
{/snippet}

{#snippet blockButton(handle: string, label = 'Block')}
	{@render act('block', label, handle, 'btn-ghost', {
		title: `Block @${handle}?`,
		message: 'They cannot be your friend or send you requests. They are not told.',
		label
	})}
{/snippet}

{#snippet sharingCard(first: boolean)}
	{@const saved = answer('sharing')}
	<form
		method="POST"
		action="?/sharing"
		class={['card border bg-base-100', first ? 'border-primary' : 'border-base-300']}
		data-testid={first ? 'sharing-prompt' : 'sharing'}
		use:enhance={busy.submit('sharing')}
	>
		<div class="card-body gap-3">
			<h2 class="card-title">
				{first ? 'You have your first friend' : 'What friends can see'}
			</h2>
			<p class="text-base-content/70">
				{first
					? 'Choose what your friends can see. Everything is off now, and it can stay that way.'
					: 'Only your friends see what you turn on.'}
				Friends never shows your email, age, school, city or if you are online.
			</p>
			{#each SHARING as s (s.name)}
				<label class="flex cursor-pointer items-start justify-between gap-3">
					<span>
						{s.label}
						<span class="block text-sm text-base-content/70">{s.help}</span>
					</span>
					<input
						type="checkbox"
						name={s.name}
						class="toggle toggle-primary"
						checked={data.sharing[s.name]}
					/>
				</label>
			{/each}
			<div class="card-actions items-center justify-end">
				{#if saved && 'message' in saved}<span role="status" class="text-sm text-success">
						{saved.message}
					</span>{/if}
				{#if saved && 'error' in saved}<span role="alert" class="text-sm text-error">
						{saved.error}
					</span>{/if}
				{#if first}
					<button form="keep-off" class="btn btn-outline" aria-busy={busy.current === 'keep-off'}>
						{@render spinner('keep-off')}Keep everything off
					</button>
				{/if}
				<button class="btn btn-primary" aria-busy={busy.current === 'sharing'}>
					{@render spinner('sharing')}{first ? 'Save my choice' : 'Save sharing'}
				</button>
			</div>
		</div>
	</form>
	{#if first}
		<!-- Sent without any choice: everything off. -->
		<form
			id="keep-off"
			method="POST"
			action="?/sharing"
			class="hidden"
			use:enhance={busy.submit('keep-off')}
		></form>
	{/if}
{/snippet}

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div>
		<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/me/settings')}>Settings</a></li>
				<li><span aria-current="page">Friends</span></li>
			</ul>
		</nav>
		<PageTitle />
		<p class="text-base-content/70">
			You are @{data.handle}. Only add people you know. You can compare times on the
			<a class="link" href={resolve('/leaderboards/friends')}>Friends ranking</a>.
		</p>
	</div>

	{#if data.askSharing}{@render sharingCard(true)}{/if}

	{#if data.received.length > 0}
		<div class="card border border-base-300 bg-base-100" data-testid="received">
			<div class="card-body gap-3">
				<h2 class="card-title">Requests for you</h2>
				<ul class="flex flex-col gap-2">
					{#each data.received as r (r.handle)}
						<li class="flex flex-wrap items-center gap-3 rounded-box bg-base-200 p-3">
							{@render who(r, `asked ${day(r.at)}`)}
							<div class="flex flex-wrap gap-2">
								{@render act('accept', 'Accept', r.handle, 'btn-primary')}
								{@render act('decline', 'Decline', r.handle, 'btn-outline')}
								{@render blockButton(r.handle, 'Decline and block')}
							</div>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}

	<div class="card border border-base-300 bg-base-100" data-testid="friends">
		<div class="card-body gap-3">
			<h2 class="card-title">My friends</h2>
			{#if data.friends.length === 0}
				<p class="text-base-content/70">
					No friends yet. Send a request below, or show someone your QR code.
				</p>
			{:else}
				<ul class="flex flex-col gap-2">
					{#each data.friends as friend (friend.handle)}
						<li class="flex flex-wrap items-center gap-3 rounded-box bg-base-200 p-3">
							{@render who(friend, undefined, true)}
							<div class="flex flex-wrap gap-2">
								{@render act('unfriend', 'Unfriend', friend.handle, 'btn-outline', {
									title: `Unfriend @${friend.handle}?`,
									message: 'You both stop seeing what the other shares. They are not told.',
									label: 'Unfriend'
								})}
								{@render blockButton(friend.handle)}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</div>

	<form
		method="POST"
		action="?/request"
		class="card border border-base-300 bg-base-100"
		data-testid="add"
		use:enhance={busy.submit('add', { reset: true })}
	>
		<div class="card-body gap-3">
			<h2 class="card-title">Add a friend</h2>
			{@render handleField('friend-handle', said)}
			{#if said && 'message' in said}
				<div role="status" class="alert alert-success"><span>{said.message}</span></div>
			{/if}
			<div class="card-actions justify-end">
				<button class="btn btn-primary" aria-busy={busy.current === 'add'}>
					{@render spinner('add')}Send request
				</button>
			</div>
		</div>
	</form>

	<div class="card border border-base-300 bg-base-100" data-testid="link">
		<div class="card-body gap-3">
			<h2 class="card-title">My friend link</h2>
			<p class="text-base-content/70">
				Anyone with this link or QR code can send you a request. You still choose who to accept.
			</p>
			<svg
				viewBox="0 0 {data.qr.size} {data.qr.size}"
				class="w-48 self-center rounded-box"
				role="img"
				aria-label="QR code of my friend link"
				shape-rendering="crispEdges"
			>
				<!-- Always dark on white: many scanners cannot read the opposite. -->
				<rect width="100%" height="100%" fill="#fff" />
				<path d={data.qr.path} fill="#000" />
			</svg>
			<input class="input w-full" readonly value={data.link} aria-label="My friend link" />
			<div class="flex flex-wrap gap-2">
				<button type="button" class="btn btn-primary" onclick={copyLink}>
					<CopyIcon class="size-4" aria-hidden="true" />Copy
				</button>
				{#if canShare}
					<button type="button" class="btn btn-outline" onclick={shareLink}>
						<Share2Icon class="size-4" aria-hidden="true" />Share
					</button>
				{/if}
				<form method="POST" action="?/resetLink" use:enhance={busy.submit('reset')}>
					<button
						type="button"
						class="btn btn-ghost"
						aria-busy={busy.current === 'reset'}
						onclick={(e) =>
							ask(e, {
								title: 'Make a new link?',
								message: 'Your old link and QR code stop working. Your friends stay.',
								label: 'Make a new link'
							})}
					>
						{#if busy.current === 'reset'}{@render spinner('reset')}{:else}
							<RotateCwIcon class="size-4" aria-hidden="true" />
						{/if}Reset
					</button>
				</form>
			</div>
		</div>
	</div>

	{#if !data.askSharing}{@render sharingCard(false)}{/if}

	<form
		method="POST"
		action="?/acceptFrom"
		class="card border border-base-300 bg-base-100"
		data-testid="accept-from"
		use:enhance={busy.submit('acceptFrom')}
	>
		<div class="card-body gap-3">
			<h2 id="accept-title" class="card-title">Who can send me requests</h2>
			<div role="radiogroup" aria-labelledby="accept-title" class="flex flex-col gap-3">
				{#each [['handle', 'Anyone who knows my handle'], ['link', 'Only people with my friend link or QR code']] as [value, label] (value)}
					<label class="flex cursor-pointer items-start gap-3">
						<input
							type="radio"
							name="accept"
							class="radio radio-primary"
							{value}
							checked={data.accept === value}
						/>
						<span>{label}</span>
					</label>
				{/each}
			</div>
			<div class="card-actions items-center justify-end">
				{#if form?.section === 'acceptFrom' && 'message' in form}<span
						role="status"
						class="text-sm text-success"
					>
						{form.message}
					</span>{/if}
				<button class="btn btn-primary" aria-busy={busy.current === 'acceptFrom'}>
					{@render spinner('acceptFrom')}Save requests
				</button>
			</div>
		</div>
	</form>

	{#if data.sent.length > 0}
		<div class="card border border-base-300 bg-base-100" data-testid="sent">
			<div class="card-body gap-3">
				<h2 class="card-title">Requests I sent</h2>
				<ul class="flex flex-col gap-2">
					{#each data.sent as r (r.handle)}
						<li class="flex flex-wrap items-center gap-3 rounded-box bg-base-200 p-3">
							{@render who(r, `sent ${day(r.at)}`)}
							{@render act('cancel', 'Cancel', r.handle, 'btn-outline')}
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}

	<div class="card border border-base-300 bg-base-100" data-testid="blocked">
		<div class="card-body gap-3">
			<h2 class="card-title">Blocked</h2>
			{#if data.blocked.length > 0}
				<ul class="flex flex-col gap-2">
					{#each data.blocked as r (r.handle)}
						<li class="flex flex-wrap items-center gap-3 rounded-box bg-base-200 p-3">
							{@render who(r)}
							{@render act('unblock', 'Unblock', r.handle, 'btn-outline')}
						</li>
					{/each}
				</ul>
			{/if}
			<p class="text-base-content/70">
				Someone you block cannot be your friend or send you requests. They are not told.
			</p>
			<form
				method="POST"
				action="?/blockHandle"
				class="flex flex-col gap-3"
				use:enhance={busy.submit('blockHandle', { reset: true })}
			>
				{@render handleField('block-handle', blockSaid)}
				{#if blockSaid && 'message' in blockSaid}
					<div role="status" class="alert alert-success"><span>{blockSaid.message}</span></div>
				{/if}
				<div class="card-actions justify-end">
					<button class="btn btn-outline" aria-busy={busy.current === 'blockHandle'}>
						{@render spinner('blockHandle')}Block member
					</button>
				</div>
			</form>
		</div>
	</div>
</section>

<ConfirmDialog
	bind:open={confirming}
	title={question.title}
	message={question.message}
	confirmLabel={question.label}
	onconfirm={() => waiting?.requestSubmit()}
/>
