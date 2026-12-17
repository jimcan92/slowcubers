import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import AppNav from './AppNav.svelte';

function current() {
	return screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
}

describe('AppNav', () => {
	afterEach(cleanup);

	it('renders the 5 tabs in the dock', () => {
		render(AppNav, { pathname: '/', variant: 'dock' });
		const labels = screen.getAllByRole('link').map((a) => a.textContent?.trim());
		expect(labels).toEqual(['Timer', 'Stats', 'Ranks', 'Store', 'Me']);
	});

	it.each([
		['/', 'Timer'],
		['/stats', 'Stats'],
		['/leaderboards/official', 'Ranks'],
		['/store/abc', 'Store'],
		['/me/settings', 'Me'],
		['/login', 'Me']
	])('marks %s as %s', (pathname, label) => {
		render(AppNav, { pathname, variant: 'dock' });
		const active = current();
		expect(active).toHaveLength(1);
		expect(active[0].textContent?.trim()).toBe(label);
	});

	it('does not mark Timer for other pages', () => {
		render(AppNav, { pathname: '/privacy', variant: 'sidebar' });
		expect(current()).toHaveLength(0);
	});

	it('links Me to login when logged out and settings when logged in', () => {
		const { unmount } = render(AppNav, { pathname: '/', variant: 'sidebar' });
		expect(screen.getByRole('link', { name: 'Me' }).getAttribute('href')).toBe('/login');
		unmount();
		render(AppNav, { pathname: '/', variant: 'sidebar', loggedIn: true });
		expect(screen.getByRole('link', { name: 'Me' }).getAttribute('href')).toBe('/me/settings');
	});
});
