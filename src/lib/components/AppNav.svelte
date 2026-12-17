<script lang="ts">
	import { isActive, navItems } from './nav.ts';

	let {
		pathname,
		loggedIn = false,
		variant
	}: { pathname: string; loggedIn?: boolean; variant: 'dock' | 'sidebar' } = $props();

	const items = $derived(navItems(loggedIn));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d in nav.ts -->
{#if variant === 'dock'}
	<nav aria-label="Main" class="dock z-30 border-t border-base-300 lg:hidden" data-testid="dock">
		{#each items as item (item.label)}
			{@const active = isActive(item, pathname)}
			<a
				href={item.href}
				class={['min-h-11', active && 'dock-active text-primary']}
				aria-current={active ? 'page' : undefined}
			>
				<item.icon class="size-5" aria-hidden="true" />
				<span class="dock-label">{item.label}</span>
			</a>
		{/each}
	</nav>
{:else}
	<nav aria-label="Main" data-testid="sidebar-nav">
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
{/if}
