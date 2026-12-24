import type { Component } from 'svelte';
import { resolve } from '$app/paths';
import TimerIcon from '@lucide/svelte/icons/timer';
import Grid3x3Icon from '@lucide/svelte/icons/grid-3x3';
import ChartLineIcon from '@lucide/svelte/icons/chart-line';
import ListIcon from '@lucide/svelte/icons/list';
import TrophyIcon from '@lucide/svelte/icons/trophy';
import UserIcon from '@lucide/svelte/icons/user';
import EllipsisIcon from '@lucide/svelte/icons/ellipsis';

export type NavItem = {
	/** Left out for Solves, which is a button: it shows or hides the panel on the timer page. */
	href?: string;
	label: string;
	icon: Component;
	match: string[];
};

const ME_PAGES = ['/more', '/cube', '/me', '/friends', '/admin', '/login', '/welcome'];

/**
 * Store is left out until it has something to show; its pages still answer.
 * "Me" needs an account, so it shows once logging in is possible.
 * `phone`: the bottom bar has room for five, so Ranks and Me are on the page behind "More".
 */
export function navItems({ loggedIn = false, canLogin = false, phone = false } = {}): NavItem[] {
	const items: NavItem[] = [
		{ href: resolve('/'), label: 'Timer', icon: TimerIcon, match: ['/'] },
		{ label: 'Solves', icon: ListIcon, match: [] },
		{ href: resolve('/stats'), label: 'Stats', icon: ChartLineIcon, match: ['/stats'] },
		{
			href: resolve('/algs'),
			label: 'Algs',
			icon: Grid3x3Icon,
			match: ['/algs', '/practice']
		}
	];
	if (phone) {
		items.push({
			href: resolve('/more'),
			label: 'More',
			icon: EllipsisIcon,
			match: [...ME_PAGES, '/leaderboards']
		});
		return items;
	}
	items.push({
		href: resolve('/leaderboards/official'),
		label: 'Ranks',
		icon: TrophyIcon,
		match: ['/leaderboards']
	});
	if (loggedIn || canLogin) {
		items.push({
			href: loggedIn ? resolve('/me/settings') : resolve('/login'),
			label: 'Me',
			icon: UserIcon,
			match: ME_PAGES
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
