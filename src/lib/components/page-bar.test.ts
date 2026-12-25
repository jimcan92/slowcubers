import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pageBar, Trail } from './page-bar.ts';

const bar = (id: string | null, data = {}, error?: unknown) =>
	pageBar({ route: { id }, data, error });

describe('pageBar', () => {
	it('has no parent, so no Back, on the pages of the tabs', () => {
		expect(bar('/stats')).toEqual({ title: 'Stats' });
		expect(bar('/algs')).toEqual({ title: 'Algorithms' });
		expect(bar('/more')).toEqual({ title: 'More' });
	});

	it.each([
		['/practice', 'Practice', '/algs'],
		['/cube', '3D cube', '/more'],
		['/leaderboards/official', 'Official WCA rankings', '/more'],
		['/leaderboards/records', 'WCA records', '/more'],
		['/leaderboards/friends', 'Friends ranking', '/more'],
		['/login', 'Log in', '/more'],
		['/friends', 'Friends', '/more'],
		['/me/profile', 'Edit profile', '/more'],
		['/me/wca', 'WCA ID', '/more'],
		['/me/privacy', 'Privacy settings', '/more'],
		['/me/theme', 'Theme', '/more'],
		['/me/login', 'Login', '/more'],
		['/me/data', 'Your data', '/more'],
		['/admin', 'App usage', '/more'],
		['/friends/add/[code]', 'Add a friend', '/friends'],
		['/privacy', 'Privacy notice', '/'],
		['/privacy/kids', 'Kids privacy', '/privacy']
	])('%s is "%s" below %s', (id, title, parent) => {
		expect(bar(id)).toMatchObject({ title, parent });
		expect(existsSync(`src/routes${id}/+page.svelte`)).toBe(true);
	});

	it('names people by their handle, and leaves their name to the page', () => {
		const ana = { handle: 'ana', displayName: 'Ana Cruz' };
		expect(bar('/friends/[handle]', { friend: ana })).toEqual({
			title: '@ana',
			heading: 'Ana Cruz',
			parent: '/friends'
		});
		expect(bar('/u/[handle]', { profile: ana })).toMatchObject({
			title: '@ana',
			parent: '/leaderboards/official'
		});
	});

	it('keeps the brand on the timer, on errors, and where the page has its own heading', () => {
		expect(bar('/')).toBeUndefined();
		expect(bar(null)).toBeUndefined();
		expect(bar('/stats', {}, { message: 'Broken' })).toBeUndefined();
		expect(bar('/u/[handle]', { profile: null })).toBeUndefined();
		expect(bar('/welcome')).toBeUndefined();
	});
});

describe('Trail', () => {
	const at = (path: string) => `https://slowcubers.test${path}`;
	function walk(...paths: string[]) {
		const trail = new Trail();
		for (const path of paths) trail.visit(at(path));
		return trail;
	}

	it('has nothing to go back to on the first page', () => {
		expect(walk('/me/wca').steps).toBe(0);
	});

	it('goes back to the page before', () => {
		expect(walk('/more', '/me/wca').steps).toBe(1);
	});

	it('goes past filters of the same page', () => {
		expect(walk('/friends', '/friends/ana', '/friends/ana?event=222').steps).toBe(2);
		expect(walk('/friends/ana', '/friends/ana?event=222').steps).toBe(0);
	});

	it('does not count a link to the page shown', () => {
		expect(walk('/friends', '/friends/ana', '/friends/ana').steps).toBe(1);
	});

	it('forgets the pages the browser went back from', () => {
		const trail = walk('/', '/privacy', '/privacy/kids');
		trail.visit(at('/privacy'), -1);
		expect(trail.steps).toBe(1);
		trail.visit(at('/'), -1);
		expect(trail.steps).toBe(0);
		trail.visit(at('/privacy'), 1);
		expect(trail.steps).toBe(1);
	});

	it('never counts pages from before a reload', () => {
		const trail = walk('/privacy');
		trail.visit(at('/'), -3);
		expect(trail.steps).toBe(0);
	});

	it('stays right when a filter takes the place of its own page', () => {
		const trail = walk('/algs', '/practice');
		trail.replace();
		trail.visit(at('/practice?set=pll'));
		expect(trail.steps).toBe(1);
		trail.visit(at('/practice?set=f2l'));
		expect(trail.steps).toBe(2);
	});

	it('does not lead back to a page its parent took the place of', () => {
		const trail = walk('/privacy/kids');
		trail.replace();
		trail.visit(at('/privacy'));
		expect(trail.steps).toBe(0);
		trail.visit(at('/terms'));
		expect(trail.steps).toBe(1);
	});
});
