import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import Login from './+page.svelte';

const social = vi.hoisted(() => vi.fn());
vi.mock('#lib/auth-client.ts', () => ({ authClient: { signIn: { social } } }));
const page = vi.hoisted(() => ({
	url: new URL('https://cubers.test/login'),
	route: { id: '/login' },
	data: {}
}));
vi.mock('$app/state', () => ({ page }));

const LEAVING = { data: { url: 'https://provider.test', redirect: true }, error: null };

const button = (name: string) => screen.getByRole('button', { name: `Continue with ${name}` });
const loading = (name: string) => button(name).querySelector('.loading') !== null;
const settled = () => new Promise((resolve) => setTimeout(resolve));

function click(name: string) {
	button(name).click();
	flushSync();
}

describe('login page', () => {
	beforeEach(() => {
		social.mockReset().mockResolvedValue(LEAVING);
		const features = { db: true, providers: ['google', 'facebook'] };
		render(Login, { data: { features } as never, params: {}, form: null } as never);
	});
	afterEach(cleanup);

	it('shows loading on the clicked button only, and starts one login', async () => {
		click('Google');
		expect(loading('Google')).toBe(true);
		expect(loading('Facebook')).toBe(false);
		expect((button('Facebook') as HTMLButtonElement).disabled).toBe(false);
		click('Google');
		click('Facebook');
		await settled();
		expect(social).toHaveBeenCalledExactlyOnceWith({ provider: 'google', callbackURL: '/' });
		// The answer is in, but the browser is still on its way out.
		expect(loading('Google')).toBe(true);
		expect(loading('Facebook')).toBe(false);
	});

	it.each([
		['/friends', '/friends'],
		['//evil.test/friends', '/'],
		['https://evil.test', '/']
	])('after the login, ?next=%s leads to %s', async (next, callbackURL) => {
		page.url = new URL(`https://cubers.test/login?next=${encodeURIComponent(next)}`);
		click('Google');
		await settled();
		expect(social).toHaveBeenCalledExactlyOnceWith({ provider: 'google', callbackURL });
		page.url = new URL('https://cubers.test/login');
	});

	it('can be used again when the page comes back from the back/forward cache', async () => {
		click('Google');
		await settled();
		const show = (persisted: boolean) => {
			window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
			flushSync();
		};
		show(false);
		expect(loading('Google')).toBe(true);
		show(true);
		expect(loading('Google')).toBe(false);
		click('Facebook');
		expect(social).toHaveBeenCalledTimes(2);
	});

	it.each([
		['an error answer', () => Promise.resolve({ data: null, error: { status: 500 } })],
		['no connection', () => Promise.reject(new TypeError('offline'))]
	])('stops loading and offers a retry after %s', async (_, answer) => {
		social.mockImplementationOnce(answer);
		click('Facebook');
		await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/reach Facebook/));
		expect(loading('Facebook')).toBe(false);
		screen.getByRole('button', { name: 'Retry' }).click();
		flushSync();
		expect(social).toHaveBeenCalledTimes(2);
		expect(loading('Facebook')).toBe(true);
	});
});
