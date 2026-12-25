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

	it('has five tabs', () => {
		render(AppNav, { pathname: '/stats' });
		expect(labels()).toEqual(['Timer', 'Solves', 'Stats', 'Algs', 'More']);
		expect(current().map((a) => a.textContent?.trim())).toEqual(['Stats']);
		expect(screen.getByRole('link', { name: 'More' }).getAttribute('href')).toBe('/more');
	});

	it.each([
		'/more',
		'/leaderboards/official',
		'/leaderboards/records',
		'/me/settings',
		'/friends/ana',
		'/admin',
		'/login',
		'/welcome'
	])('marks %s as More', (pathname) => {
		render(AppNav, { pathname });
		expect(current().map((a) => a.textContent?.trim())).toEqual(['More']);
	});

	it('shows a spinner on the marked item while its page loads', () => {
		render(AppNav, { pathname: '/me/settings', loading: true });
		const spinners = document.querySelectorAll('.loading');
		expect(spinners).toHaveLength(1);
		expect(spinners[0].closest('a')).toBe(screen.getByRole('link', { name: 'More' }));
	});

	it('counts friend requests on More, and says what the number is', () => {
		render(AppNav, { pathname: '/', requests: 2 });
		const more = screen.getByRole('link', { name: 'More , 2 friend requests' });
		expect(more.querySelector('.badge')?.textContent?.trim()).toBe('2');
		expect(document.querySelectorAll('.badge')).toHaveLength(1);
	});

	it('does not mark Timer for other pages', () => {
		render(AppNav, { pathname: '/privacy' });
		expect(current()).toHaveLength(0);
	});

	it('has Solves as a toggle for them', () => {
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

	it('marks only Solves while they cover the timer', () => {
		const ontimer = vi.fn();
		render(AppNav, { pathname: '/', panelShown: true, ontimer });
		expect(current()).toHaveLength(0);
		const timer = screen.getByRole('link', { name: 'Timer' });
		timer.addEventListener('click', (e) => e.preventDefault());
		timer.click();
		expect(ontimer).toHaveBeenCalledOnce();
	});
});
