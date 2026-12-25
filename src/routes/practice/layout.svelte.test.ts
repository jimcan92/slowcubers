// The root layout opens the practice times of the account on every page, not only on /practice.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import { practice } from '#lib/states/practice.svelte.ts';
import { timer } from '#lib/states/timer.svelte.ts';
import { ui } from '#lib/states/ui.svelte.ts';
import Layout from '../+layout.svelte';

const page = vi.hoisted(() => ({
	url: new URL('https://cubers.test/privacy'),
	route: { id: '/privacy' },
	data: {},
	state: {}
}));
vi.mock('$app/state', () => ({
	page,
	navigating: { to: null },
	updated: { current: false, check: async () => false }
}));
vi.mock('$app/navigation', () => ({
	afterNavigate: () => {},
	goto: vi.fn(),
	replaceState: vi.fn()
}));
vi.mock('#lib/states/pwa.svelte.ts', () => ({
	pwa: { start() {}, dialog: false, offered: false },
	registerWorker() {}
}));

let setAccount: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	vi.spyOn(timer, 'setAccount').mockResolvedValue();
	setAccount = vi.spyOn(practice, 'setAccount').mockResolvedValue();
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

const children = createRawSnippet(() => ({ render: () => '<p>page</p>' }));
const open = (user: object | null, profile: object | null) =>
	render(Layout, {
		data: { user, profile, features: { db: false, providers: [] } },
		params: {},
		children
	} as never);

it('shows the solves of another tab, but never during a solve', async () => {
	const refresh = vi.spyOn(timer, 'refresh').mockImplementation(async () => {
		timer.stale = false;
	});
	timer.loaded = true;
	open(null, null);
	ui.focus = true;
	await tick();
	timer.stale = true;
	await tick();
	expect(refresh).not.toHaveBeenCalled();
	ui.focus = false;
	await tick();
	expect(refresh).toHaveBeenCalledOnce();
	timer.loaded = false;
});

it.each([
	['logged out', null, null, null],
	['without a finished profile', { id: 'ana' }, null, null],
	['for a member', { id: 'ana' }, { handle: 'ana' }, 'ana']
])('opens the practice times %s', (_, user, profile, account) => {
	open(user, profile);
	expect(setAccount).toHaveBeenCalledExactlyOnceWith(account);
});
