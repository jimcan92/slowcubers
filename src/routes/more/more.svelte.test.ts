import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { friendRequests } from '#lib/states/friends.svelte.ts';
import More from './+page.svelte';

vi.mock('$app/state', () => ({ page: { route: { id: '/more' }, data: {} } }));

const ANA = { user: { id: 'u1', name: 'Ana' }, profile: { handle: 'ana' } };

function open(who: object, providers = ['google']) {
	const data = { user: null, profile: null, features: { providers }, ...who };
	render(More, { data, params: {}, form: null } as never);
}
const rows = () =>
	within(screen.getByRole('list'))
		.getAllByRole('link')
		.map((a) => [a.textContent?.trim(), a.getAttribute('href')]);

describe('/more', () => {
	afterEach(() => {
		cleanup();
		friendRequests.count = 0;
	});

	it('leads a member to their pages', () => {
		open(ANA);
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['My profile', '/u/ana'],
			['Friends', '/friends'],
			['Settings', '/me/settings']
		]);
		expect(document.querySelector('.badge')).toBeNull();
	});

	it('counts friend requests on Friends, and says what the number is', () => {
		friendRequests.count = 12;
		open(ANA);
		const friends = screen.getByRole('link', { name: /^Friends\s*, 12 friend requests$/ });
		expect(friends.querySelector('.badge')?.textContent?.trim()).toBe('9+');
		expect(document.querySelectorAll('.badge')).toHaveLength(1);
	});

	it('leads a login without a profile to the page that makes one', () => {
		open({ user: ANA.user });
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['Finish your profile', '/welcome']
		]);
	});

	it('offers to log in only when that is possible', () => {
		open({});
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['Log in', '/login']
		]);
		cleanup();
		open({}, []);
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube']
		]);
	});

	it('has the legal links', () => {
		open({});
		const legal = screen.getByRole('navigation', { name: 'Legal' });
		expect(within(legal).getByRole('link', { name: 'Privacy' })).toBeTruthy();
	});
});
