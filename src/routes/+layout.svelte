<script lang="ts">
	import './layout.css';
	import { page } from '$app/state';
	import { ModeWatcher } from 'mode-watcher';
	import TimerIcon from '@lucide/svelte/icons/timer';
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import StoreIcon from '@lucide/svelte/icons/store';
	import UserIcon from '@lucide/svelte/icons/user';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Separator } from '#lib/components/ui/separator/index.js';
	import { Toaster } from '#lib/components/ui/sonner/index.js';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';

	let { children } = $props();

	const nav = [
		{ href: '/timer', label: 'Timer', icon: TimerIcon },
		{ href: '/leaderboard', label: 'Leaderboard', icon: TrophyIcon },
		{ href: '/store', label: 'Store', icon: StoreIcon },
		{ href: '/profile', label: 'Profile', icon: UserIcon }
	];
</script>

<ModeWatcher />
<Toaster />

<div class="flex min-h-dvh flex-col">
	<header class="sticky top-0 z-10 bg-background/80 backdrop-blur">
		<div class="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2">
			<a href="/" class="flex items-center gap-2 font-bold">
				<img src="/favicon.svg" alt="" class="size-7" />
				<span>SlowCubers</span>
			</a>
			<nav class="flex items-center gap-1">
				{#each nav as item (item.href)}
					{@const active = page.url.pathname.startsWith(item.href)}
					<Button
						href={item.href}
						variant={active ? 'secondary' : 'ghost'}
						aria-current={active ? 'page' : undefined}
						aria-label={item.label}
					>
						<item.icon data-icon="inline-start" />
						<span class="hidden sm:inline">{item.label}</span>
					</Button>
				{/each}
				<ThemeToggle />
			</nav>
		</div>
		<Separator />
	</header>

	<main class="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
		{@render children()}
	</main>

	<Separator />
	<footer class="px-4 py-4 text-center text-xs text-muted-foreground">
		SlowCubers · a community for cubers in the Philippines and beyond. Scrambles by
		<a class="underline" href="https://js.cubing.net/cubing/" rel="noopener">cubing.js</a>.
	</footer>
</div>
