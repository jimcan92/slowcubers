<script lang="ts">
	import { tick } from 'svelte';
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
	const isTimer = $derived(page.url.pathname === '/');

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
	<a
		href={resolve('/')}
		class="btn min-h-11 px-2 text-lg font-bold btn-ghost"
		aria-label="SlowCubers home"
	>
		<img src="/favicon.svg" alt="" class="size-7" />
		SlowCubers
	</a>
{/snippet}

{#snippet legal(cls: string)}
	<nav aria-label="Legal" class={cls}>
		{#each LEGAL_LINKS as l (l.href)}
			<a class="link link-hover inline-flex min-h-11 items-center" href={l.href}>{l.label}</a>
		{/each}
		<a
			class="link link-hover inline-flex min-h-11 items-center"
			href="https://github.com/jimcan92/slowcubers"
			rel="noopener"
		>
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
	<div class="drawer-content flex min-h-dvh min-w-0 flex-col" inert={menuOpen}>
		{#if !ui.focus}
			<header class="sticky top-0 z-20 border-b border-base-300 bg-base-100">
				<div class="navbar min-h-14 gap-2 px-2">
					<button
						bind:this={menuTrigger}
						type="button"
						class="drawer-button btn btn-ghost btn-square min-h-11 min-w-11"
						aria-label="Open menu"
						aria-expanded={menuOpen}
						aria-controls="navigation-menu"
						onclick={openMenu}
					>
						<MenuIcon class="size-5" aria-hidden="true" />
					</button>
					<div class="flex-1">{@render brand()}</div>
					<ThemePicker />
				</div>
			</header>
		{/if}
		<OfflineBanner />
		<main
			id="main"
			class={['w-full flex-1 p-4', isTimer ? 'flex flex-col' : 'mx-auto max-w-5xl py-6']}
		>
			{@render children()}
		</main>
		{#if !ui.focus && !isTimer}
			<footer class="border-t border-base-300 p-4 text-sm text-base-content/70">
				{@render legal('flex flex-wrap justify-center gap-x-4 gap-y-2')}
			</footer>
		{/if}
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
					class="btn btn-ghost btn-square min-h-11 min-w-11"
					aria-label="Close menu"
					onclick={closeMenu}
				>
					<XIcon class="size-5" aria-hidden="true" />
				</button>
			</div>
			<AppNav pathname={page.url.pathname} {loggedIn} />
			<nav aria-label="Legal" class="mt-auto">
				<ul class="menu menu-sm w-full p-0">
					{#each LEGAL_LINKS as l (l.href)}
						<li><a class="min-h-11" href={l.href}>{l.label}</a></li>
					{/each}
					<li>
						<a class="min-h-11" href="https://github.com/jimcan92/slowcubers" rel="noopener">
							Source code (AGPL-3.0)
						</a>
					</li>
				</ul>
			</nav>
		</aside>
	</div>
</div>

<Toaster />
