<script lang="ts">
	import { resolve } from '$app/paths';
	import '../app.css';
	import { page } from '$app/state';
	import AppNav from '#lib/components/AppNav.svelte';
	import OfflineBanner from '#lib/components/OfflineBanner.svelte';
	import ThemePicker from '#lib/components/ThemePicker.svelte';
	import Toaster from '#lib/components/Toaster.svelte';
	import { LEGAL_LINKS } from '#lib/components/nav.ts';
	import { afterNavigate, replaceState } from '$app/navigation';
	import { takeNotice } from '#lib/states/notices.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';

	let { data, children } = $props();

	const loggedIn = $derived(!!data.user);
	const isTimer = $derived(page.url.pathname === '/');

	// Solve sync runs for members (logged in with a finished profile) on every page.
	$effect(() => {
		timer.setAccount(data.user && data.profile ? data.user.id : null).catch(() => {});
	});

	afterNavigate(({ to }) => {
		if (!to?.url) return;
		const notice = takeNotice(to.url);
		if (!notice) return;
		toasts.show(notice.message, { kind: notice.kind, ms: 10_000 });
		// Same page minus `?notice`: not a navigation to resolve.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(notice.clean, page.state);
	});
</script>

{#snippet brand()}
	<a href={resolve('/')} class="btn px-2 text-lg font-bold btn-ghost" aria-label="SlowCubers home">
		<img src="/favicon.svg" alt="" class="size-7" />
		SlowCubers
	</a>
{/snippet}

{#snippet legal(cls: string)}
	<nav aria-label="Legal" class={cls}>
		{#each LEGAL_LINKS as l (l.href)}
			<a class="link link-hover" href={l.href}>{l.label}</a>
		{/each}
		<a class="link link-hover" href="https://github.com/jimcan92/slowcubers" rel="noopener">
			Source code (AGPL-3.0)
		</a>
	</nav>
{/snippet}

<a href="#main" class="btn absolute -top-20 left-2 z-50 btn-sm focus:top-2">Skip to content</a>

<div class="min-h-dvh bg-base-100 lg:flex">
	{#if !ui.focus}
		<aside
			class="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 border-r border-base-300 bg-base-200 p-4 lg:flex"
			data-testid="sidebar"
		>
			{@render brand()}
			<AppNav variant="sidebar" pathname={page.url.pathname} {loggedIn} />
			<div class="mt-auto flex flex-col gap-3">
				<ThemePicker placement="dropdown-top" />
				{@render legal('flex flex-col gap-1 text-sm text-base-content/70')}
			</div>
		</aside>
	{/if}

	<div class="flex min-h-dvh min-w-0 flex-1 flex-col">
		{#if !ui.focus}
			<header
				class="sticky top-0 z-20 border-b border-base-300 bg-base-100/90 backdrop-blur lg:hidden"
			>
				<div class="navbar min-h-12 px-2">
					<div class="flex-1">{@render brand()}</div>
					<ThemePicker />
				</div>
			</header>
		{/if}

		<OfflineBanner />

		<main
			id="main"
			class={['mx-auto w-full max-w-5xl flex-1 px-4 py-6', !ui.focus && isTimer && 'pb-24 lg:pb-6']}
		>
			{@render children()}
		</main>

		{#if !ui.focus && !isTimer}
			<footer class="border-t border-base-300 p-4 pb-24 text-sm text-base-content/70 lg:hidden">
				{@render legal('flex flex-wrap justify-center gap-x-4 gap-y-2')}
			</footer>
		{/if}
	</div>

	{#if !ui.focus}
		<AppNav variant="dock" pathname={page.url.pathname} {loggedIn} />
	{/if}
</div>

<Toaster />
