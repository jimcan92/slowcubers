import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import AppNav from './AppNav.svelte';

function current() {
	return screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
}

describe('AppNav', () => {
	afterEach(cleanup);

	const labels = () => screen.getAllByRole('link').map((a) => a.textContent?.trim());

	it('leaves out Me until logging in is possible', () => {
		const { unmount } = render(AppNav, { pathname: '/' });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats']);
		unmount();
		render(AppNav, { pathname: '/', canLogin: true });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Me']);
	});

	it.each(['menu', 'rail', 'tabs'] as const)('has the same links as a %s', (variant) => {
		render(AppNav, { pathname: '/stats', variant });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats']);
		expect(current().map((a) => a.textContent?.trim())).toEqual(['Stats']);
	});

	it.each([
		['/', 'Timer'],
		['/solves', 'Solves'],
		['/stats', 'Stats'],
		['/me/settings', 'Me'],
		['/login', 'Me']
	])('marks %s as %s', (pathname, label) => {
		render(AppNav, { pathname, canLogin: true });
		const active = current();
		expect(active).toHaveLength(1);
		expect(active[0].textContent?.trim()).toBe(label);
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
});
