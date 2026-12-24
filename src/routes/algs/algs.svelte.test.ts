import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { practice } from '#lib/states/practice.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import Algs from './+page.svelte';

const page = vi.hoisted(() => ({ url: new URL('https://cubers.test/algs'), route: {}, data: {} }));
vi.mock('$app/state', () => ({ page }));

let init: ReturnType<typeof vi.spyOn>;

function open(search = '') {
	page.url = new URL(`https://cubers.test/algs${search}`);
	render(Algs, { data: {}, params: {}, form: null } as never);
}
const cases = () => screen.getAllByRole('listitem');

beforeEach(() => {
	toasts.items = [];
	init = vi.spyOn(practice, 'init').mockResolvedValue();
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('/algs', () => {
	it.each([
		['', 'OLL', 57],
		['?set=pll', 'PLL', 21],
		['?set=f2l', 'F2L', 41],
		['?set=oll2', '2-look OLL', 10],
		['?set=pll2', '2-look PLL', 6],
		['?set=zbll', 'OLL', 57]
	])('%s shows %s with its %i cases', (search, label, count) => {
		open(search);
		const tabs = screen.getByRole('navigation', { name: 'Algorithm sets' });
		const active = within(tabs)
			.getAllByRole('link')
			.filter((a) => a.getAttribute('aria-current') === 'page');
		expect(active.map((a) => a.textContent?.trim())).toEqual([label]);
		expect(cases()).toHaveLength(count);
		expect(screen.getByRole('link', { name: `Practice ${label}` })).toBeTruthy();
	});

	it('opens a case', async () => {
		open('?set=pll');
		await userEvent.click(screen.getByRole('button', { name: /^T perm/ }));
		expect(screen.getByRole('dialog', { name: 'T perm' })).toBeTruthy();
	});

	it('still shows the cases when the times cannot be opened', async () => {
		init.mockRejectedValue(new Error('blocked'));
		open();
		await vi.waitFor(() => expect(toasts.items.map((t) => t.kind)).toEqual(['error']));
		expect(cases()).toHaveLength(57);
	});
});
