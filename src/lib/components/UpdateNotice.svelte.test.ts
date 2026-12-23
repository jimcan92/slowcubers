import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import UpdateNotice from './UpdateNotice.svelte';

const updated = vi.hoisted(() => ({ current: false }));
vi.mock('$app/state', () => ({ updated }));

describe('UpdateNotice', () => {
	afterEach(cleanup);

	it('says nothing while this is the newest version', () => {
		updated.current = false;
		render(UpdateNotice);
		expect(screen.queryByText(/new version/)).toBeNull();
	});

	it('reloads only when asked', () => {
		updated.current = true;
		const reload = vi.fn();
		render(UpdateNotice, { reload });
		expect(reload).not.toHaveBeenCalled();
		screen.getByRole('button', { name: 'Update' }).click();
		expect(reload).toHaveBeenCalledOnce();
	});

	it('goes away for later', () => {
		updated.current = true;
		render(UpdateNotice);
		screen.getByRole('button', { name: 'Later' }).click();
		flushSync();
		expect(screen.queryByText(/new version/)).toBeNull();
	});
});
