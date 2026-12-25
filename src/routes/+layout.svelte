<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { on } from 'svelte/events';
	import { MediaQuery } from 'svelte/reactivity';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import '../app.css';
	import { navigating, page } from '$app/state';
	import AppNav from '#lib/components/AppNav.svelte';
	import { navItems, tabIndex } from '#lib/components/nav.ts';
	import { goBack, pageBar, trail } from '#lib/components/page-bar.ts';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import InstallDialog from '#lib/components/InstallDialog.svelte';
	import OfflineStatus from '#lib/components/OfflineStatus.svelte';
	import ThemePicker from '#lib/components/ThemePicker.svelte';
	import Toaster from '#lib/components/Toaster.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { deviceCounts, takeSource } from '#lib/states/counts.ts';
	import { friendRequests } from '#lib/states/friends.svelte.ts';
	import { takeNotice } from '#lib/states/notices.ts';
	import { practice } from '#lib/states/practice.svelte.ts';
	import { pwa, registerWorker } from '#lib/states/pwa.svelte.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { leaveSideways } from '#lib/utils/sideways.ts';
	import { keepAwake } from '#lib/utils/wake-lock.ts';
	import { keepsTouch, Swipe, type Step } from '#lib/utils/swipe.ts';

	let { data, children } = $props();

	// Not in onMount: the browser offers the install prompt once, and early.
	if (browser) {
		pwa.start();
		registerWorker();
		if (untrack(() => data.features.db)) deviceCounts.start();
	}

	const loggedIn = $derived(!!data.user);
	const canLogin = $derived(data.features.providers.length > 0);
	const isTimer = $derived(page.url.pathname === '/');
	/** These fill the screen exactly, also on phones. */
	const isFull = $derived(
		isTimer || ['/practice', '/cube', '/two-hand'].includes(page.url.pathname)
	);
	/** Covers the screen itself: no header, no tabs. */
	const isTwoHand = $derived(page.url.pathname === '/two-hand');
	const isStats = $derived(page.url.pathname === '/stats');
	/** On desktop these fill the screen exactly, and their long tables scroll inside. */
	const fits = $derived(isStats || page.url.pathname === resolve('/leaderboards/official'));
	const desktop = new MediaQuery('min-width: 1024px', false);

	/** What the phone header shows in place of the brand. */
	const bar = $derived(pageBar(page));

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

	// Below lg a swipe goes to the tab beside this one, in the order of the bottom bar.
	const items = $derived(navItems({ loggedIn, canLogin, phone: true }));
	const tab = $derived(tabIndex(items, page.url.pathname, ui.panel));
	/** Zoomed in, one finger moves around the page. */
	let zoomed = $state(false);
	const swipeable = $derived(!desktop.current && tab >= 0 && !zoomed);
	/** Where the new tab's content comes from, while it slides in. */
	let slide = $state<Step>(0);
	const swipe = new Swipe();
	/** The press began on something a swipe must not take over. */
	let blocked = false;

	$effect(() => {
		const view = window.visualViewport;
		if (!view) return;
		return on(view, 'resize', () => (zoomed = view.scale > 1.01));
	});

	/** Before the press starts or stops the timer or closes a menu, and before its touchstart. */
	function onpointerdowncapture() {
		// The timer measures itself on a press, so nothing may be moving then.
		slide = 0;
		blocked = ui.focus || !!document.querySelector('dialog[open], details.dropdown[open]');
	}

	function point(e: TouchEvent) {
		const { clientX, clientY } = e.changedTouches[0];
		return { x: clientX, y: clientY, t: e.timeStamp };
	}

	function ontouchstart(e: TouchEvent) {
		const inMain = !!(e.target as Element).closest('#main');
		if (e.touches.length === 1 && swipeable && !blocked && inMain) {
			swipe.start(point(e), innerWidth);
		} else swipe.drop();
	}

	function ontouchmove(e: TouchEvent) {
		if (!swipe.move(point(e))) return;
		if (keepsTouch(e.target as Element) || ui.yieldPress?.() === false) swipe.drop();
	}

	async function ontouchend(e: TouchEvent) {
		// Where the browser scrolls it reports few moves, so the last one may still decide. Not on the
		// timer: its press has just been handled as a tap.
		if (!swipe.claimed && !ui.focus) ontouchmove(e);
		if (!swipe.claimed) return;
		// No click on whatever the swipe began on.
		if (e.cancelable) e.preventDefault();
		const step = swipe.end(point(e));
		const next = items[tab + step];
		if (!step || !next || navigating.to) return;
		if (!next.href) await togglePanel();
		else if (next.href === page.url.pathname) ui.panel = false;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve()d in nav.ts
		else await goto(next.href);
		slide = step;
	}

	// Members (logged in with a finished profile) have their own solves, synced on every page.
	// `pre`: before the page shows, so it never starts with another account's solves.
	const member = $derived(data.user && data.profile ? data.user.id : null);
	$effect.pre(() => {
		const id = member;
		// The pages report a database that cannot be opened.
		untrack(() => timer.setAccount(id)).catch(() => {});
		untrack(() => practice.setAccount(id)).catch(() => {});
	});

	$effect(() => void friendRequests.check(member));

	// During inspection and the solve, all the time on the two-hand timer, where hardly anything is
	// touched, and on every page when the user turned it on.
	const awake = $derived(ui.focus || isTwoHand || timer.settings.keepAwake);
	$effect(() => void keepAwake(awake));

	// Solves made in another tab, but nothing may change on screen during a solve.
	$effect(() => {
		if (timer.stale && timer.loaded && !ui.focus) untrack(() => timer.refresh()).catch(() => {});
	});

	// The daily totals of /admin. Never during a solve: what waits is sent after it.
	onMount(() => void deviceCounts.whenReady((time) => timer.hasSolvesBefore(time)));
	$effect(() => {
		if (timer.finished) untrack(() => deviceCounts.add('solve'));
	});
	$effect(() => {
		if (!ui.focus) untrack(() => void deviceCounts.send());
	});

	afterNavigate((nav) => {
		const { to } = nav;
		void friendRequests.check(member);
		if (!to?.url) return;
		trail.visit(to.url.href, nav.type === 'popstate' ? nav.delta : 0);
		if (to.url.pathname !== '/') ui.panel = false;
		if (to.url.pathname !== '/two-hand') void leaveSideways();
		const source = takeSource(to.url);
		if (source) deviceCounts.add(source.metric);
		const notice = takeNotice(source?.clean ?? to.url);
		if (notice) toasts.show(notice.message, { kind: notice.kind, ms: 10_000 });
		const clean = notice?.clean ?? source?.clean;
		// Same page minus `?from` and `?notice`: not a navigation to resolve.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		if (clean) replaceState(clean, page.state);
	});
</script>

<svelte:window
	{onpointerdowncapture}
	{ontouchstart}
	{ontouchmove}
	{ontouchend}
	ontouchcancel={() => swipe.drop()}
/>

{#snippet brand()}
	<a
		href={resolve('/')}
		class={['btn px-2 text-lg btn-ghost', bar && 'max-lg:hidden']}
		aria-label="SlowCubers home"
	>
		<img src="/favicon.svg" alt="" class="size-7" />
		SlowCubers
	</a>
{/snippet}

<a href="#main" class="btn absolute -top-20 left-2 z-50 btn-sm focus:top-2">Skip to content</a>

<!-- Clipped only during the slide, which would widen the page. -->
<div class={['min-h-dvh bg-base-100', slide && 'overflow-x-clip']}>
	<div
		class={[
			'flex min-w-0',
			isFull ? 'h-dvh overflow-hidden' : 'min-h-dvh',
			fits && 'lg:h-dvh lg:overflow-hidden'
		]}
	>
		{#if desktop.current && !isTwoHand}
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
					requests={friendRequests.count}
					variant="rail"
					panelShown={timer.settings.panel}
					ontoggle={togglePanel}
				/>
				<div class="mt-auto flex flex-col items-center gap-1">
					{#if pwa.offered}
						<button
							type="button"
							class="btn btn-square btn-ghost"
							aria-label="Install app"
							title="Install app"
							aria-haspopup="dialog"
							onclick={() => (pwa.dialog = true)}
						>
							<DownloadIcon class="size-5" aria-hidden="true" />
						</button>
					{/if}
					<OfflineStatus />
					<ThemePicker placement="dropdown-right dropdown-end" />
				</div>
			</header>
		{/if}
		<div class="flex min-w-0 flex-1 flex-col">
			{#if !desktop.current && !isTwoHand}
				<header
					class={[
						'phone-bar sticky top-0 z-20 box-content flex h-13 shrink-0 items-center gap-1 bg-base-100 px-safe-1 pt-[env(safe-area-inset-top)]',
						!isTimer && 'border-b border-base-300',
						ui.focus && 'invisible'
					]}
				>
					{#if ui.toolbar}
						{@render ui.toolbar()}
					{:else}
						<!-- Until the page runs, a desktop shows this header too: with the brand, as its page has
						     the title. -->
						{#if bar?.parent}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- resolve()d in page-bar.ts -->
							<a
								href={bar.parent}
								class="btn btn-square btn-ghost lg:hidden"
								aria-label="Back"
								data-sveltekit-replacestate
								onclick={goBack}
							>
								<ArrowLeftIcon class="size-5" aria-hidden="true" />
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
						<div class="min-w-0 flex-1">
							{@render brand()}
							{#if bar}
								<svelte:element
									this={bar.heading ? 'p' : 'h1'}
									class={['truncate text-lg font-semibold lg:hidden', !bar.parent && 'pl-3']}
								>
									{bar.title}
								</svelte:element>
							{/if}
						</div>
						{#if pwa.offered}
							<button
								type="button"
								class="btn btn-soft btn-sm btn-primary"
								aria-haspopup="dialog"
								onclick={() => (pwa.dialog = true)}
							>
								Install app
							</button>
						{/if}
					{/if}
					<OfflineStatus />
					<ThemePicker />
				</header>
			{/if}
			<main
				id="main"
				data-swipe={swipeable ? '' : undefined}
				style:--slide={slide || undefined}
				onanimationend={(e) => e.target === e.currentTarget && (slide = 0)}
				class={[
					slide && 'slide-in',
					'min-h-0 w-full flex-1',
					isFull ? 'px-safe-0 flex flex-col' : 'px-safe-4 mx-auto py-4',
					!isFull && (isStats ? 'max-w-7xl' : 'max-w-5xl'),
					!isFull && !fits && 'lg:py-6',
					// Scrolls only on a screen too low for the smallest table.
					fits && 'lg:flex lg:flex-col lg:overflow-y-auto lg:py-4'
				]}
			>
				{@render children()}
			</main>
			{#if !isFull}
				<!-- Phones have these links on /more, in the settings and on /login. Here they stay for
				     crawlers and the reviewers of the login providers. -->
				<footer class="border-t border-base-300 p-4 text-sm text-base-content/70 max-lg:hidden">
					<LegalLinks />
				</footer>
			{/if}
			{#if !desktop.current && !isTwoHand}
				<div
					class={[
						'px-safe-0 sticky bottom-0 z-20 shrink-0 border-t border-base-300 bg-base-200 pb-[env(safe-area-inset-bottom)]',
						ui.focus && 'invisible'
					]}
				>
					<AppNav
						pathname={navPath}
						loading={slowNav}
						{loggedIn}
						{canLogin}
						requests={friendRequests.count}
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

<InstallDialog {loggedIn} />
<Toaster bare={isTwoHand} />
