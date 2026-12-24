import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import TimerIcon from '@lucide/svelte/icons/timer';
import Grid3x3Icon from '@lucide/svelte/icons/grid-3x3';
import ChartLineIcon from '@lucide/svelte/icons/chart-line';
import ListIcon from '@lucide/svelte/icons/list';
import TrophyIcon from '@lucide/svelte/icons/trophy';
import UserIcon from '@lucide/svelte/icons/user';

export type NavItem = {
	/** Left out for Solves, which is a button: it shows or hides the panel on the timer page. */
	href?: string;
	label: string;
	icon: Component;
	match: string[];
};

/**
 * Store is left out until it has something to show; its pages still answer.
 * "Me" needs an account, so it shows once logging in is possible.
 */
export function navItems({ loggedIn = false, canLogin = false } = {}): NavItem[] {
	const items: NavItem[] = [
		{ href: resolve('/'), label: 'Timer', icon: TimerIcon, match: ['/'] },
		{ label: 'Solves', icon: ListIcon, match: [] },
		{ href: resolve('/stats'), label: 'Stats', icon: ChartLineIcon, match: ['/stats'] },
		{
			href: resolve('/algs'),
			label: 'Algs',
			icon: Grid3x3Icon,
			match: ['/algs', '/practice']
		},
		{
			href: resolve('/leaderboards/official'),
			label: 'Ranks',
			icon: TrophyIcon,
			match: ['/leaderboards']
		}
	];
	if (loggedIn || canLogin) {
		items.push({
			href: loggedIn ? resolve('/me/settings') : resolve('/login'),
			label: 'Me',
			icon: UserIcon,
			match: ['/me', '/friends', '/admin', '/login', '/welcome']
		});
	}
	return items;
}

export function isActive(item: NavItem, pathname: string): boolean {
	return item.match.some((m) =>
		m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(m + '/')
	);
}

/** The tab whose own page is open, or -1 on any other page (subpages too). `panel`: Solves is open. */
export function tabIndex(items: NavItem[], pathname: string, panel: boolean): number {
	if (pathname === '/' && panel) return items.findIndex((i) => !i.href);
	return items.findIndex((i) => i.href === pathname);
}

export const LEGAL_LINKS = [
	{ href: resolve('/privacy'), label: 'Privacy' },
	{ href: resolve('/privacy/kids'), label: 'Kids privacy' },
	{ href: resolve('/terms'), label: 'Terms' },
	{ href: resolve('/store-rules'), label: 'Store rules' }
];
