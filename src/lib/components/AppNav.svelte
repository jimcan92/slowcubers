<script lang="ts">
	import { isActive, navItems } from './nav.ts';

	let {
		pathname,
		loggedIn = false,
		canLogin = false,
		variant = 'menu'
	}: {
		pathname: string;
		loggedIn?: boolean;
		canLogin?: boolean;
		/** `menu` in the drawer, `rail` at the left on desktop, `tabs` at the bottom on phones. */
		variant?: 'menu' | 'rail' | 'tabs';
	} = $props();

	const items = $derived(navItems({ loggedIn, canLogin }));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d in nav.ts -->

{#if variant === 'menu'}
	<nav aria-label="Main" data-testid="drawer-nav">
		<ul class="menu menu-lg w-full p-0">
			{#each items as item (item.label)}
				{@const active = isActive(item, pathname)}
				<li>
					<a
						href={item.href}
						class={[active && 'menu-active']}
						aria-current={active ? 'page' : undefined}
					>
						<item.icon class="size-5" aria-hidden="true" />
						{item.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
{:else}
	<nav
		aria-label={variant === 'rail' ? 'Sidebar' : 'Tabs'}
		class={variant === 'rail' ? 'flex flex-col gap-1' : 'flex'}
	>
		{#each items as item (item.label)}
			{@const active = isActive(item, pathname)}
			<a
				href={item.href}
				class={[
					'flex flex-col items-center justify-center gap-1 rounded-field text-xs font-medium',
					variant === 'rail' ? 'h-15 w-15 hover:bg-base-300' : 'h-14 flex-1',
					!active && 'text-base-content/70',
					active && (variant === 'rail' ? 'bg-base-300' : 'text-primary')
				]}
				aria-current={active ? 'page' : undefined}
			>
				<item.icon class={['size-5', active && 'text-primary']} aria-hidden="true" />
				{item.label}
			</a>
		{/each}
	</nav>
{/if}
