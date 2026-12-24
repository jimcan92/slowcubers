import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { navItems } from './nav.ts';

const labels = (who: Parameters<typeof navItems>[0]) => navItems(who).map((i) => i.label);

describe('navItems', () => {
	it('phones have the same five, logged in or not', () => {
		const five = ['Timer', 'Solves', 'Stats', 'Algs', 'More'];
		expect(labels({ phone: true })).toEqual(five);
		expect(labels({ phone: true, canLogin: true })).toEqual(five);
		expect(labels({ phone: true, loggedIn: true })).toEqual(five);
		expect(existsSync('src/routes/more/+page.svelte')).toBe(true);
	});

	it('the rail has room for Ranks and Me', () => {
		expect(labels({ loggedIn: true })).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks', 'Me']);
	});
});
