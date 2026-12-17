import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import OfflineBanner from './OfflineBanner.svelte';

const MESSAGE = /You're offline/;

function setOnline(value: boolean) {
	vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
	window.dispatchEvent(new Event(value ? 'online' : 'offline'));
	flushSync();
}

describe('OfflineBanner', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('is hidden while online', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
		render(OfflineBanner);
		expect(screen.queryByText(MESSAGE)).toBeNull();
	});

	it('shows on offline and hides on online', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
		render(OfflineBanner);

		setOnline(false);
		expect(screen.getByText(MESSAGE)).toBeTruthy();

		setOnline(true);
		expect(screen.queryByText(MESSAGE)).toBeNull();
	});

	it('shows at start when the browser is already offline', () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		render(OfflineBanner);
		expect(screen.getByText(MESSAGE)).toBeTruthy();
	});
});
