<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { Timer, Trophy, User, Store } from '@lucide/svelte';

	let { children } = $props();

	const nav = [
		{ href: '/timer', label: 'Timer', icon: Timer },
		{ href: '/leaderboard', label: 'Leaderboard', icon: Trophy },
		{ href: '/store', label: 'Store', icon: Store },
		{ href: '/profile', label: 'Profile', icon: User }
	];
</script>

<div class="flex min-h-dvh flex-col">
	<header class="border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
		<div class="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
			<a href="/" class="flex items-center gap-2 font-bold">
				<img src="/favicon.svg" alt="" class="size-7" />
				<span>SlowCubers</span>
			</a>
			<nav class="flex gap-1">
				{#each nav as item (item.href)}
					{@const active = page.url.pathname.startsWith(item.href)}
					<a
						href={item.href}
						class={['btn-ghost px-2 sm:px-3', active && 'bg-zinc-100 text-teal-700 dark:bg-zinc-800 dark:text-teal-400']}
						aria-current={active ? 'page' : undefined}
					>
						<item.icon class="size-4" />
						<span class="hidden sm:inline">{item.label}</span>
					</a>
				{/each}
			</nav>
		</div>
	</header>

	<main class="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
		{@render children()}
	</main>

	<footer class="muted border-t border-zinc-200 px-4 py-4 text-center text-xs dark:border-zinc-800">
		SlowCubers · a community for cubers in the Philippines and beyond. Scrambles by
		<a class="underline" href="https://js.cubing.net/cubing/" rel="noopener">cubing.js</a>.
	</footer>
</div>
