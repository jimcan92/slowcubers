<script lang="ts">
	import { isActive, navItems } from './nav.ts';

	let { pathname, loggedIn = false }: { pathname: string; loggedIn?: boolean } = $props();

	const items = $derived(navItems(loggedIn));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d in nav.ts -->

<nav aria-label="Main" data-testid="drawer-nav">
	<ul class="menu w-full gap-1 p-0">
		{#each items as item (item.label)}
			{@const active = isActive(item, pathname)}
			<li>
				<a
					href={item.href}
					class={['min-h-11 text-base', active && 'menu-active']}
					aria-current={active ? 'page' : undefined}
				>
					<item.icon class="size-5" aria-hidden="true" />
					{item.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
