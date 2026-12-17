<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import StoreIcon from '@lucide/svelte/icons/store';
	import UserIcon from '@lucide/svelte/icons/user';
	import ThemePicker from '#lib/components/ThemePicker.svelte';
	import Toaster from '#lib/components/Toaster.svelte';

	let { children } = $props();

	const nav = [
		{ href: '/timer', label: 'Timer', icon: TimerIcon },
		{ href: '/leaderboard', label: 'Leaderboard', icon: TrophyIcon },
		{ href: '/store', label: 'Store', icon: StoreIcon },
		{ href: '/profile', label: 'Profile', icon: UserIcon }
	];
</script>

<div class="flex min-h-dvh flex-col bg-base-100">
	<header class="sticky top-0 z-10 border-b border-base-300 bg-base-100/80 backdrop-blur">
		<div class="navbar mx-auto max-w-5xl px-4">
			<div class="flex-1">
				<a href="/" class="btn btn-ghost px-2 text-lg font-bold">
					<img src="/favicon.svg" alt="" class="size-7" />
					SlowCubers
				</a>
			</div>
			<nav class="flex items-center gap-1">
				{#each nav as item (item.href)}
					{@const active = page.url.pathname.startsWith(item.href)}
					<a
						href={item.href}
						class={['btn btn-ghost px-2 sm:px-3', active && 'btn-active text-primary']}
						aria-current={active ? 'page' : undefined}
						aria-label={item.label}
					>
						<item.icon class="size-4" />
						<span class="hidden sm:inline">{item.label}</span>
					</a>
				{/each}
				<ThemePicker />
			</nav>
		</div>
	</header>

	<main class="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
		{@render children()}
	</main>

	<footer class="footer footer-center border-t border-base-300 p-4 text-xs text-base-content/60">
		<aside>
			<p>
				SlowCubers · a community for cubers in the Philippines and beyond. Scrambles by
				<a class="link" href="https://js.cubing.net/cubing/" rel="noopener">cubing.js</a>.
			</p>
		</aside>
	</footer>
</div>

<Toaster />
