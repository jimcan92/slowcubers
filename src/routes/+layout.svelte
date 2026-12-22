<script lang="ts">
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import XIcon from '@lucide/svelte/icons/x';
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

	let menuOpen = $state(false);
	let menuTrigger = $state<HTMLButtonElement>();
	let closeButton = $state<HTMLButtonElement>();

	async function openMenu() {
		menuOpen = true;
		await tick();
		// daisyUI's .drawer-side stays `visibility: hidden` for a short transition delay
		// (and is inert until the update lands), so focus() is ignored at first:
		// retry each frame until "Close menu" actually takes focus, for up to 1 s.
		const start = performance.now();
		const tryFocus = () => {
			if (!menuOpen || !closeButton || document.activeElement === closeButton) return;
			closeButton.focus();
			if (document.activeElement !== closeButton && performance.now() - start < 1000)
				requestAnimationFrame(tryFocus);
		};
		requestAnimationFrame(tryFocus);
	}

	async function closeMenu(e?: MouseEvent) {
		const pointer = !!e && e.detail > 0;
		menuOpen = false;
		await tick();
		if (pointer) (document.activeElement as HTMLElement | null)?.blur();
		else menuTrigger?.focus();
	}

	const loggedIn = $derived(!!data.user);
	const canLogin = $derived(data.features.providers.length > 0);
	const isTimer = $derived(page.url.pathname === '/');
	const desktop = new MediaQuery('min-width: 1024px', false);

	// Solve sync runs for members (logged in with a finished profile) on every page.
	$effect(() => {
		timer.setAccount(data.user && data.profile ? data.user.id : null).catch(() => {});
	});

	afterNavigate(({ to }) => {
		menuOpen = false;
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
	<a href={resolve('/')} class="btn px-2 text-lg btn-ghost" aria-label="SlowCubers home">
		<img src="/favicon.svg" alt="" class="size-7" />
		SlowCubers
	</a>
{/snippet}

{#snippet menuButton()}
	<button
		bind:this={menuTrigger}
		type="button"
		class="btn btn-square btn-ghost"
		aria-label="Open menu"
		title="Menu"
		aria-expanded={menuOpen}
		aria-controls="navigation-menu"
		onclick={openMenu}
	>
		<MenuIcon class="size-5" aria-hidden="true" />
	</button>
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

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && menuOpen) closeMenu();
	}}
/>

<div class="drawer min-h-dvh bg-base-100">
	<input
		id="main-drawer"
		type="checkbox"
		class="drawer-toggle"
		tabindex="-1"
		aria-hidden="true"
		bind:checked={menuOpen}
	/>
	<div
		class={['drawer-content flex min-w-0', isTimer ? 'h-dvh overflow-hidden' : 'min-h-dvh']}
		inert={menuOpen}
	>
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
				<AppNav pathname={page.url.pathname} {loggedIn} {canLogin} variant="rail" />
				<div class="mt-auto flex flex-col items-center gap-1">
					<ThemePicker placement="dropdown-right dropdown-end" />
					{@render menuButton()}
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
					{@render menuButton()}
					{#if ui.toolbar}
						{@render ui.toolbar()}
					{:else}
						<div class="flex-1">{@render brand()}</div>
						<ThemePicker />
					{/if}
				</header>
			{/if}
			<OfflineBanner />
			<main
				id="main"
				class={['min-h-0 w-full flex-1', isTimer ? 'flex flex-col' : 'mx-auto max-w-5xl p-4 py-6']}
			>
				{@render children()}
			</main>
			{#if !isTimer}
				<footer class="border-t border-base-300 p-4 text-sm text-base-content/70">
					{@render legal('flex flex-wrap justify-center gap-x-4 gap-y-2')}
				</footer>
			{/if}
			{#if !desktop.current}
				<div
					class={[
						'sticky bottom-0 z-20 shrink-0 border-t border-base-300 bg-base-200 pb-[env(safe-area-inset-bottom)]',
						ui.focus && 'invisible'
					]}
				>
					<AppNav pathname={page.url.pathname} {loggedIn} {canLogin} variant="tabs" />
				</div>
			{/if}
		</div>
	</div>
	<div class="drawer-side z-30" inert={!menuOpen || ui.focus}>
		<button
			type="button"
			tabindex="-1"
			aria-hidden="true"
			class="drawer-overlay"
			onclick={closeMenu}
		></button>
		<aside
			id="navigation-menu"
			class="flex min-h-full w-80 max-w-[90vw] flex-col gap-4 bg-base-200 p-4"
			aria-label="Navigation menu"
		>
			<div class="flex items-center justify-between">
				{@render brand()}
				<button
					bind:this={closeButton}
					class="btn btn-ghost btn-square"
					aria-label="Close menu"
					onclick={closeMenu}
				>
					<XIcon class="size-5" aria-hidden="true" />
				</button>
			</div>
			<AppNav pathname={page.url.pathname} {loggedIn} {canLogin} />
			{#if ui.toolbar && !desktop.current}
				<div class="flex items-center justify-between px-3">
					<span>Theme</span>
					<ThemePicker />
				</div>
			{/if}
			<nav aria-label="Legal" class="mt-auto">
				<ul class="menu menu-sm w-full p-0">
					{#each LEGAL_LINKS as l (l.href)}
						<li><a href={l.href}>{l.label}</a></li>
					{/each}
					<li>
						<a href="https://github.com/jimcan92/slowcubers" rel="noopener">
							Source code (AGPL-3.0)
						</a>
					</li>
				</ul>
			</nav>
		</aside>
	</div>
</div>

<Toaster />
