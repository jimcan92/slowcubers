import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { pwa } from '#lib/states/pwa.svelte.ts';
import Sidebar from './Sidebar.svelte';

const user = userEvent.setup();
const nav = () => screen.getByRole('navigation', { name: 'Sidebar' });
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const labels = () => within(nav()).getAllByRole('listitem').map(text);
const current = () =>
	screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
const solves = () => screen.getByRole('button', { name: 'Solves' });
const tips = () =>
	[...document.querySelectorAll<HTMLElement>('.tooltip')].map((el) => el.dataset.tip);

const resize = (width: number) =>
	(window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({
		width,
		height: 800
	});

beforeEach(() => {
	localStorage.clear();
	resize(1280);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('Sidebar', () => {
	it('leaves out Me until logging in is possible', () => {
		const { unmount } = render(Sidebar, { pathname: '/' });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks']);
		unmount();
		render(Sidebar, { pathname: '/', canLogin: true });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'Ranks', 'Me']);
		expect(screen.getByRole('link', { name: 'Me' }).getAttribute('href')).toBe('/login');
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
		['/login', 'Me'],
		['/more', 'Me']
	])('marks %s as %s', (pathname, label) => {
		render(Sidebar, { pathname, loggedIn: true });
		expect(current().map(text)).toEqual([label]);
		expect([...document.querySelectorAll('nav .menu-active')]).toEqual(current());
	});

	it('marks nothing for other pages', () => {
		render(Sidebar, { pathname: '/privacy' });
		expect(current()).toHaveLength(0);
	});

	it('shows a spinner on the marked item while its page loads', () => {
		render(Sidebar, { pathname: '/me/settings', loggedIn: true, loading: true });
		const spinners = document.querySelectorAll('.loading');
		expect(spinners).toHaveLength(1);
		expect(spinners[0].closest('a')).toBe(screen.getByRole('link', { name: 'Me' }));
	});

	it.each([1280, 1100])('counts friend requests on Me at %i px', (width) => {
		resize(width);
		const { unmount } = render(Sidebar, { pathname: '/', loggedIn: true, requests: 1 });
		const me = screen.getByRole('link', { name: /^Me\s*, 1 friend request$/ });
		expect(text(me.querySelector('.badge')!)).toBe('1');
		expect(document.querySelectorAll('.badge')).toHaveLength(1);
		unmount();
		render(Sidebar, { pathname: '/', loggedIn: true, requests: 12 });
		expect(screen.getByRole('link', { name: /12 friend requests$/ }).textContent).toContain('9+');
	});

	it.each([1280, 1100])('Solves is a toggle and never looks like the page at %i px', (width) => {
		resize(width);
		const ontoggle = vi.fn();
		const { unmount } = render(Sidebar, { pathname: '/', panelShown: true, ontoggle });
		const shown = solves().childElementCount;
		expect(solves().getAttribute('aria-pressed')).toBe('true');
		expect(solves().className).not.toContain('menu-active');
		expect(current().map(text)).toEqual(['Timer']);
		solves().click();
		expect(ontoggle).toHaveBeenCalledOnce();
		unmount();
		const { rerender } = render(Sidebar, { pathname: '/', panelShown: false });
		expect(solves().getAttribute('aria-pressed')).toBe('false');
		expect(solves().childElementCount).toBe(shown - 1);
		return rerender({ pathname: '/stats', panelShown: true }).then(() =>
			expect(solves().getAttribute('aria-pressed')).toBe('false')
		);
	});

	it('collapses to icons with tooltips, and remembers it', async () => {
		const { unmount } = render(Sidebar, { pathname: '/' });
		expect(tips()).toEqual([]);
		const button = screen.getByRole('button', { name: 'Collapse sidebar' });
		expect(button.getAttribute('aria-expanded')).toBe('true');
		await user.click(button);
		expect(button.getAttribute('aria-expanded')).toBe('false');
		expect(tips()).toEqual([
			'Timer',
			'Solves',
			'Stats',
			'Algs',
			'Ranks',
			'Theme',
			'Expand sidebar'
		]);
		expect(screen.getByRole('link', { name: 'Stats' })).toBeTruthy();
		unmount();

		render(Sidebar, { pathname: '/' });
		await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
		expect(tips()).toEqual([]);
		cleanup();
		render(Sidebar, { pathname: '/' });
		expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeTruthy();
	});

	it('has only icons below 1280 px, with nothing to expand', () => {
		resize(1279);
		render(Sidebar, { pathname: '/' });
		expect(tips()).toContain('Timer');
		expect(screen.queryByRole('button', { name: /sidebar$/ })).toBeNull();
	});

	it('offers the app and says when it is offline', async () => {
		vi.spyOn(pwa, 'offered', 'get').mockReturnValue(true);
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		render(Sidebar, { pathname: '/' });
		await user.click(screen.getByRole('button', { name: 'Install app' }));
		expect(pwa.dialog).toBe(true);
		pwa.dialog = false;
		expect(text(await screen.findByRole('button', { name: 'Offline' }))).toBe('Offline');
	});
});
