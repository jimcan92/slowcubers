import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import AppNav from './AppNav.svelte';

function current() {
	return screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
}

describe('AppNav', () => {
	afterEach(cleanup);

	const labels = () =>
		[...screen.getByRole('navigation').children].map((el) => el.textContent?.trim());
	const solves = () => screen.getByRole('button', { name: 'Solves' });

	it('leaves out Me until logging in is possible', () => {
		const { unmount } = render(AppNav, { pathname: '/' });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks']);
		unmount();
		render(AppNav, { pathname: '/', canLogin: true });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks', 'Me']);
	});

	it.each(['rail', 'tabs'] as const)('has the same items as a %s', (variant) => {
		render(AppNav, { pathname: '/stats', variant });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks']);
		expect(current().map((a) => a.textContent?.trim())).toEqual(['Stats']);
	});

	it.each([
		['/', 'Timer'],
		['/stats', 'Stats'],
		['/algs', 'Algs'],
		['/practice', 'Algs'],
		['/leaderboards/official', 'Ranks'],
		['/leaderboards/records', 'Ranks'],
		['/me/settings', 'Me'],
		['/friends/ana', 'Me'],
		['/login', 'Me']
	])('marks %s as %s', (pathname, label) => {
		render(AppNav, { pathname, canLogin: true });
		const active = current();
		expect(active).toHaveLength(1);
		expect(active[0].textContent?.trim()).toBe(label);
	});

	it('shows a spinner on the marked item while its page loads', () => {
		render(AppNav, { pathname: '/me/settings', loggedIn: true, loading: true });
		const spinners = document.querySelectorAll('.loading');
		expect(spinners).toHaveLength(1);
		expect(spinners[0].closest('a')).toBe(screen.getByRole('link', { name: 'Me' }));
	});

	it('counts friend requests on Me, and says what the number is', () => {
		const { unmount } = render(AppNav, { pathname: '/', loggedIn: true, requests: 1 });
		const me = screen.getByRole('link', { name: 'Me , 1 friend request' });
		expect(me.querySelector('.badge')?.textContent?.trim()).toBe('1');
		expect(document.querySelectorAll('.badge')).toHaveLength(1);
		unmount();
		render(AppNav, { pathname: '/', loggedIn: true, requests: 12 });
		expect(screen.getByRole('link', { name: /12 friend requests$/ }).textContent).toContain('9+');
	});

	it('does not mark Timer for other pages', () => {
		render(AppNav, { pathname: '/privacy' });
		expect(current()).toHaveLength(0);
	});

	it('links Me to login when logged out and settings when logged in', () => {
		const { unmount } = render(AppNav, { pathname: '/', canLogin: true });
		expect(screen.getByRole('link', { name: 'Me' }).getAttribute('href')).toBe('/login');
		unmount();
		render(AppNav, { pathname: '/', loggedIn: true });
		expect(screen.getByRole('link', { name: 'Me' }).getAttribute('href')).toBe('/me/settings');
	});

	it('has Solves as a toggle for the panel', () => {
		const ontoggle = vi.fn();
		const { unmount } = render(AppNav, { pathname: '/', panelShown: true, ontoggle });
		expect(solves().getAttribute('type')).toBe('button');
		expect(solves().getAttribute('aria-pressed')).toBe('true');
		solves().click();
		expect(ontoggle).toHaveBeenCalledOnce();
		unmount();
		render(AppNav, { pathname: '/', panelShown: false });
		expect(solves().getAttribute('aria-pressed')).toBe('false');
	});

	it('does not mark Solves away from the timer page', () => {
		render(AppNav, { pathname: '/stats', panelShown: true });
		expect(solves().getAttribute('aria-pressed')).toBe('false');
	});

	it('keeps Timer marked beside the panel, but not under it on phones', () => {
		const { unmount } = render(AppNav, { pathname: '/', variant: 'rail', panelShown: true });
		expect(current().map((a) => a.textContent?.trim())).toEqual(['Timer']);
		unmount();
		const ontimer = vi.fn();
		render(AppNav, { pathname: '/', variant: 'tabs', panelShown: true, ontimer });
		expect(current()).toHaveLength(0);
		const timer = screen.getByRole('link', { name: 'Timer' });
		timer.addEventListener('click', (e) => e.preventDefault());
		timer.click();
		expect(ontimer).toHaveBeenCalledOnce();
	});
});
