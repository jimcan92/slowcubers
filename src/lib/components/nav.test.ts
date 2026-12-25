import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isActive, navItems } from './nav.ts';

const labels = (who: Parameters<typeof navItems>[0]) => navItems(who).map((i) => i.label);

describe('navItems', () => {
	it('phones have the same five, logged in or not', () => {
		const five = ['Timer', 'Solves', 'Stats', 'Algs', 'More'];
		expect(labels({ phone: true })).toEqual(five);
		expect(labels({ phone: true, canLogin: true })).toEqual(five);
		expect(labels({ phone: true, loggedIn: true })).toEqual(five);
		expect(existsSync('src/routes/more/+page.svelte')).toBe(true);
	});

	it('the sidebar has room for Ranks and Me', () => {
		expect(labels({ loggedIn: true })).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks', 'Me']);
	});

	it('Me leads to More, or to the login page', () => {
		const me = (loggedIn: boolean) =>
			navItems({ loggedIn, canLogin: true }).find((i) => i.label === 'Me')?.href;
		expect(me(true)).toBe('/more');
		expect(me(false)).toBe('/login');
	});

	it('the 3D cube is below More, and Me in the sidebar', () => {
		const marked = (phone: boolean) =>
			navItems({ loggedIn: true, phone })
				.filter((i) => isActive(i, '/cube'))
				.map((i) => i.label);
		expect(marked(true)).toEqual(['More']);
		expect(marked(false)).toEqual(['Me']);
	});
});
