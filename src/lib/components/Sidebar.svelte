<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import CheckIcon from '@lucide/svelte/icons/check';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import PanelLeftCloseIcon from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpenIcon from '@lucide/svelte/icons/panel-left-open';
	import WifiOffIcon from '@lucide/svelte/icons/wifi-off';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import { isActive, navItems } from './nav.ts';
	import OfflineStatus from './OfflineStatus.svelte';
	import ThemePicker from './ThemePicker.svelte';

	let {
		pathname,
		loggedIn = false,
		canLogin = false,
		panelShown = false,
		loading = false,
		requests = 0,
		brand,
		ontoggle = () => {}
	}: {
		pathname: string;
		loggedIn?: boolean;
		canLogin?: boolean;
		/** The solves panel is shown on the timer page. */
		panelShown?: boolean;
		/** `pathname` is still on its way: its item shows a spinner. */
		loading?: boolean;
		/** Friend requests waiting for an answer: a badge on Me. */
		requests?: number;
		/** The logo with the name. */
		brand?: Snippet;
		ontoggle?: () => void;
	} = $props();

	const KEY = 'slowcubers:sidebar';
	const ICONS = 'icons';

	const wide = new MediaQuery('min-width: 1280px');
	// Read right away, as the server does not render this: it never jumps.
	let collapsed = $state(localStorage.getItem(KEY) === ICONS);
	/** Without labels: chosen, or for want of room. */
	const icons = $derived(collapsed || !wide.current);

	const items = $derived(navItems({ loggedIn, canLogin }));
	const panel = $derived(pathname === '/' && panelShown);
	let offline = $state(false);

	function toggle() {
		collapsed = !collapsed;
		if (collapsed) localStorage.setItem(KEY, ICONS);
		else localStorage.removeItem(KEY);
	}

	/** For the `<li>`. The label as a tooltip, but not over an open theme menu. */
	const row = $derived(
		icons
			? 'tooltip tooltip-right has-[details[open]]:before:hidden has-[details[open]]:after:hidden'
			: ''
	);
	const square = $derived(icons ? 'aspect-square place-content-center' : '');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d in nav.ts -->

{#snippet label(Icon: Component, text: string)}
	<Icon class="size-5" aria-hidden="true" />
	<span class={[icons && 'sr-only']}>{text}</span>
{/snippet}

<!-- Expanded it is as wide as the solves panel, so the timer between them is in the middle. -->
<div class={['flex h-full flex-col gap-2 border-r border-base-300 py-2', !icons && 'w-76']}>
	{#if icons}
		<a
			href={resolve('/')}
			class="btn mx-auto btn-square btn-ghost"
			aria-label="SlowCubers home"
			title="SlowCubers"
		>
			<img src="/icons/app.svg" alt="" class="size-8" />
		</a>
	{:else}
		<div class="px-3">{@render brand?.()}</div>
	{/if}
	<nav aria-label="Sidebar">
		<ul class="menu w-full gap-1">
			{#each items as item (item.label)}
				{@const active = item.href ? isActive(item, pathname) : panel}
				{@const badge = item.label === 'Me' ? requests : 0}
				<li class={row} data-tip={item.label}>
					{#if item.href}
						<a
							href={item.href}
							class={[square, active && 'menu-active']}
							aria-current={active ? 'page' : undefined}
						>
							{#if loading && active}
								<span class="loading loading-sm loading-spinner" aria-hidden="true"></span>
								<span class={[icons && 'sr-only']}>{item.label}</span>
							{:else}
								{@render label(item.icon, item.label)}
							{/if}
							{#if badge}
								<span
									class={['badge badge-xs badge-primary', icons && 'absolute top-1 right-1']}
									aria-hidden="true"
								>
									{badge > 9 ? '9+' : badge}
								</span>
								<span class="sr-only">, {badge} friend {badge === 1 ? 'request' : 'requests'}</span>
							{/if}
						</a>
					{:else}
						<!-- Not a page: it shows or hides the panel beside the timer, and says which quietly. -->
						<button type="button" class={square} aria-pressed={active} onclick={ontoggle}>
							{@render label(item.icon, item.label)}
							{#if active && icons}
								<span class="absolute top-2 right-2 status status-primary" aria-hidden="true"
								></span>
							{:else if active}
								<CheckIcon class="size-4" aria-hidden="true" />
							{/if}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</nav>
	<ul class="menu mt-auto w-full gap-1">
		{#if pwa.offered}
			<li class={row} data-tip="Install app">
				<button
					type="button"
					class={square}
					aria-haspopup="dialog"
					onclick={() => (pwa.dialog = true)}
				>
					{@render label(DownloadIcon, 'Install app')}
				</button>
			</li>
		{/if}
		<!-- Always here, for a screen reader to hear the change. -->
		<li class={offline ? row : 'sr-only'} data-tip="Offline">
			<OfflineStatus bind:offline button={square}>
				{@render label(WifiOffIcon, 'Offline')}
				<span
					class={['status status-warning', icons ? 'absolute top-2 right-2' : 'justify-self-end']}
					aria-hidden="true"
				></span>
			</OfflineStatus>
		</li>
		<li class={row} data-tip="Theme">
			<ThemePicker placement="dropdown-right dropdown-end" button={['after:hidden', square]}>
				{@render label(PaletteIcon, 'Theme')}
			</ThemePicker>
		</li>
		{#if wide.current}
			{@const text = icons ? 'Expand sidebar' : 'Collapse sidebar'}
			<li class={row} data-tip={text}>
				<button type="button" class={square} aria-expanded={!icons} onclick={toggle}>
					{@render label(icons ? PanelLeftOpenIcon : PanelLeftCloseIcon, text)}
				</button>
			</li>
		{/if}
	</ul>
</div>
