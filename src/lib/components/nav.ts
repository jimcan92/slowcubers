import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import TimerIcon from '@lucide/svelte/icons/timer';
import ChartLineIcon from '@lucide/svelte/icons/chart-line';
import TrophyIcon from '@lucide/svelte/icons/trophy';
import StoreIcon from '@lucide/svelte/icons/store';
import UserIcon from '@lucide/svelte/icons/user';

export type NavItem = { href: string; label: string; icon: Component; match: string[] };

export function navItems(loggedIn: boolean): NavItem[] {
	return [
		{ href: resolve('/'), label: 'Timer', icon: TimerIcon, match: ['/'] },
		{ href: resolve('/stats'), label: 'Stats', icon: ChartLineIcon, match: ['/stats'] },
		{ href: resolve('/leaderboards'), label: 'Ranks', icon: TrophyIcon, match: ['/leaderboards'] },
		{ href: resolve('/store'), label: 'Store', icon: StoreIcon, match: ['/store'] },
		{
			href: loggedIn ? resolve('/me/settings') : resolve('/login'),
			label: 'Me',
			icon: UserIcon,
			match: ['/me', '/login', '/welcome']
		}
	];
}

export function isActive(item: NavItem, pathname: string): boolean {
	return item.match.some((m) =>
		m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(m + '/')
	);
}

export const LEGAL_LINKS = [
	{ href: resolve('/privacy'), label: 'Privacy' },
	{ href: resolve('/privacy/kids'), label: 'Kids privacy' },
	{ href: resolve('/terms'), label: 'Terms' },
	{ href: resolve('/store-rules'), label: 'Store rules' }
];
