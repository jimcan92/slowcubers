<script lang="ts">
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import '../app.css';
	import { navigating, page } from '$app/state';
	import AppNav from '#lib/components/AppNav.svelte';
	import OfflineBanner from '#lib/components/OfflineBanner.svelte';
	import ThemePicker from '#lib/components/ThemePicker.svelte';
	import Toaster from '#lib/components/Toaster.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { takeNotice } from '#lib/states/notices.ts';
	import { pwa, registerWorker } from '#lib/states/pwa.svelte.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { keepAwake } from '#lib/utils/wake-lock.ts';

	let { data, children } = $props();

	// Not in onMount: the browser offers the install prompt once, and early.
	if (browser) {
		pwa.start();
		registerWorker();
	}

	const loggedIn = $derived(!!data.user);
	const canLogin = $derived(data.features.providers.length > 0);
	const isTimer = $derived(page.url.pathname === '/');
	const isStats = $derived(page.url.pathname === '/stats');
	const desktop = new MediaQuery('min-width: 1024px', false);

	/** Marks the tapped item at once: a page that waits for the server would seem to ignore the tap. */
	const navPath = $derived(navigating.to?.url.pathname ?? page.url.pathname);
	/** Only when it takes a while, so quick pages do not flicker. */
	let slowNav = $state(false);
	$effect(() => {
		if (!navigating.to) return;
		const t = setTimeout(() => (slowNav = true), 150);
		return () => {
			clearTimeout(t);
			slowNav = false;
		};
	});

	/** "Solves" shows or hides the panel on the timer page; from other pages it opens it there. */
	async function togglePanel() {
		if (ui.focus) return;
		if (desktop.current) {
			// Load the saved settings first, or saving would write defaults over them.
			// They load even when the solves cannot; the page reports that itself.
			await timer.init().catch(() => {});
			timer.saveSettings({ panel: !isTimer || !timer.settings.panel });
		} else {
			ui.panel = !isTimer || !ui.panel;
		}
		if (!isTimer) await goto(resolve('/'));
	}

	// Members (logged in with a finished profile) have their own solves, synced on every page.
	// `pre`: before the page shows, so it never starts with another account's solves.
	const member = $derived(data.user && data.profile ? data.user.id : null);
	$effect.pre(() => {
		const id = member;
		// The pages report a database that cannot be opened.
		untrack(() => timer.setAccount(id)).catch(() => {});
	});

	// During inspection and the solve, and on every page when the user turned it on.
	const awake = $derived(ui.focus || timer.settings.keepAwake);
	$effect(() => void keepAwake(awake));

	afterNavigate(({ to }) => {
		if (!to?.url) return;
		if (to.url.pathname !== '/') ui.panel = false;
		const notice = takeNotice(to.url);
		if (!notice) return;
		toasts.show(notice.message, { kind: notice.kind, ms: 10_000 });
		// Same page minus `?notice`: not a navigation to resolve.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(notice.clean, page.state);
	});
</script>

{#snippet brand()}
	<a href={resolve('/')} class="btn px-2 text-lg btn-ghost" aria-label="SlowCubers home">
		<img src="/favicon.svg" alt="" class="size-7" />
		SlowCubers
	</a>
{/snippet}

<a href="#main" class="btn absolute -top-20 left-2 z-50 btn-sm focus:top-2">Skip to content</a>

<div class="min-h-dvh bg-base-100">
	<div class={['flex min-w-0', isTimer ? 'h-dvh overflow-hidden' : 'min-h-dvh']}>
		{#if desktop.current}
			<!-- Hidden, not removed, while solving: nothing may move when the timer starts. -->
			<header
				class={[
					'sticky top-0 z-20 flex h-dvh w-19 shrink-0 flex-col items-center gap-4 border-r border-base-300 bg-base-200 py-3',
					ui.focus && 'invisible'
				]}
			>
				<a
					href={resolve('/')}
					class="btn btn-square btn-ghost"
					aria-label="SlowCubers home"
					title="SlowCubers"
				>
					<img src="/favicon.svg" alt="" class="size-8" />
				</a>
				<AppNav
					pathname={navPath}
					loading={slowNav}
					{loggedIn}
					{canLogin}
					variant="rail"
					panelShown={timer.settings.panel}
					ontoggle={togglePanel}
				/>
				<div class="mt-auto flex flex-col items-center gap-1">
					<ThemePicker placement="dropdown-right dropdown-end" />
				</div>
			</header>
		{/if}
		<div class="flex min-w-0 flex-1 flex-col">
			{#if !desktop.current}
				<header
					class={[
						'sticky top-0 z-20 flex h-13 shrink-0 items-center gap-1 bg-base-100 px-1',
						!isTimer && 'border-b border-base-300',
						ui.focus && 'invisible'
					]}
				>
					{#if ui.toolbar}
						{@render ui.toolbar()}
					{:else}
						<div class="flex-1">{@render brand()}</div>
					{/if}
					<ThemePicker />
				</header>
			{/if}
			<OfflineBanner />
			<main
				id="main"
				class={[
					'min-h-0 w-full flex-1',
					isTimer ? 'flex flex-col' : 'mx-auto p-4',
					!isTimer && (isStats ? 'max-w-7xl lg:py-6' : 'max-w-5xl py-6')
				]}
			>
				{@render children()}
			</main>
			{#if !isTimer}
				<footer class="border-t border-base-300 p-4 text-sm text-base-content/70">
					<LegalLinks />
				</footer>
			{/if}
			{#if !desktop.current}
				<div
					class={[
						'sticky bottom-0 z-20 shrink-0 border-t border-base-300 bg-base-200 pb-[env(safe-area-inset-bottom)]',
						ui.focus && 'invisible'
					]}
				>
					<AppNav
						pathname={navPath}
						loading={slowNav}
						{loggedIn}
						{canLogin}
						variant="tabs"
						panelShown={ui.panel}
						ontoggle={togglePanel}
						ontimer={() => (ui.panel = false)}
					/>
				</div>
			{/if}
		</div>
	</div>
</div>

<Toaster />
