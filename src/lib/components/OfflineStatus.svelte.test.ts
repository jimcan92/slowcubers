import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { toasts } from '#lib/states/toast.svelte.ts';
import OfflineStatus from './OfflineStatus.svelte';

const icon = () => screen.queryByRole('button', { name: 'Offline' });

function setOnline(value: boolean) {
	vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
	window.dispatchEvent(new Event(value ? 'online' : 'offline'));
	flushSync();
}

describe('OfflineStatus', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		toasts.items = [];
	});

	it('is hidden while online', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
		render(OfflineStatus);
		expect(icon()).toBeNull();
		expect(screen.getByRole('status').textContent).toBe('');
	});

	it('shows on offline and hides on online', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
		render(OfflineStatus);

		setOnline(false);
		expect(icon()).toBeTruthy();
		expect(screen.getByRole('status').textContent).toBe("You're offline");

		setOnline(true);
		expect(icon()).toBeNull();
	});

	it('shows at start when the browser is already offline', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		render(OfflineStatus);
		expect(icon()).toBeTruthy();
	});

	it('explains itself once, however often it is tapped', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		render(OfflineStatus);
		icon()!.click();
		icon()!.click();
		expect(toasts.items.map((t) => t.message)).toEqual([
			expect.stringContaining('Your solves are saved')
		]);
	});
});
