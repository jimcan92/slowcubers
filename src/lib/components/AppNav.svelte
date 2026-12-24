<script lang="ts">
	import { isActive, navItems, type NavItem } from './nav.ts';

	let {
		pathname,
		loggedIn = false,
		canLogin = false,
		variant = 'rail',
		panelShown = false,
		loading = false,
		requests = 0,
		ontoggle = () => {},
		ontimer = () => {}
	}: {
		pathname: string;
		loggedIn?: boolean;
		canLogin?: boolean;
		/** Rail at the left on desktop, tabs at the bottom on phones. */
		variant?: 'rail' | 'tabs';
		/** The solves panel is shown on the timer page (on phones: in place of the timer). */
		panelShown?: boolean;
		/** `pathname` is still on its way: its item shows a spinner. */
		loading?: boolean;
		/** Friend requests waiting for an answer: a badge on Me, or on More where that holds Me. */
		requests?: number;
		ontoggle?: () => void;
		/** The Timer link was used, also when already on the timer page. */
		ontimer?: () => void;
	} = $props();

	const items = $derived(navItems({ loggedIn, canLogin, phone: variant === 'tabs' }));
	const panel = $derived(pathname === '/' && panelShown);

	function marked(item: NavItem) {
		if (!item.href) return panel;
		// On phones the panel covers the timer, so only Solves is marked then.
		if (item.label === 'Timer' && variant === 'tabs' && panel) return false;
		return isActive(item, pathname);
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d in nav.ts -->

<nav
	aria-label={variant === 'rail' ? 'Sidebar' : 'Tabs'}
	class={variant === 'rail' ? 'flex flex-col gap-1' : 'flex'}
>
	{#each items as item (item.label)}
		{@const active = marked(item)}
		{@const cls = [
			'group flex cursor-pointer flex-col items-center justify-center gap-1 rounded-field text-xs',
			// Lower on a phone on its side, where the page needs the height.
			variant === 'rail' ? 'h-15 w-15' : 'h-16 min-w-0 flex-1 [@media(max-height:500px)]:h-14',
			active ? 'font-semibold' : 'font-medium text-base-content/70'
		]}
		{@const badge = item.label === 'Me' || item.label === 'More' ? requests : 0}
		{#snippet content()}
			<!-- The look of Material 3: only the pill around the icon shows the state, not the whole item. -->
			<span
				class={[
					'relative grid h-8 max-w-full place-items-center rounded-full group-active:bg-base-content/15',
					variant === 'rail' ? 'w-14 group-hover:bg-base-content/10' : 'w-16'
				]}
			>
				<span
					class={[
						'absolute inset-0 rounded-full bg-primary/25 transition duration-200 ease-out',
						!active && 'scale-x-0 opacity-0'
					]}
					aria-hidden="true"
				></span>
				{#if loading && active}
					<span class="loading loading-sm loading-spinner text-primary" aria-hidden="true"></span>
				{:else}
					<span class="indicator">
						<item.icon class="size-6" aria-hidden="true" />
						{#if badge}
							<span class="indicator-item badge badge-xs badge-primary" aria-hidden="true">
								{badge > 9 ? '9+' : badge}
							</span>
						{/if}
					</span>
				{/if}
			</span>
			{item.label}
			{#if badge}
				<span class="sr-only">, {badge} friend {badge === 1 ? 'request' : 'requests'}</span>
			{/if}
		{/snippet}
		{#if item.href}
			<a
				href={item.href}
				class={cls}
				aria-current={active ? 'page' : undefined}
				onclick={item.label === 'Timer' ? ontimer : undefined}
			>
				{@render content()}
			</a>
		{:else}
			<button type="button" class={cls} aria-pressed={active} onclick={ontoggle}>
				{@render content()}
			</button>
		{/if}
	{/each}
</nav>
