import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { pwa, type InstallWay } from '#lib/states/pwa.svelte.ts';
import SettingsDialog from './SettingsDialog.svelte';

function open(way: InstallWay | undefined) {
	vi.spyOn(pwa, 'install', 'get').mockReturnValue(way);
	render(SettingsDialog, { open: true });
	expect(screen.getByText('Sound cues')).toBeTruthy();
}

describe('SettingsDialog: install app', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('has no row when there is nothing to install', () => {
		open(undefined);
		expect(screen.queryByText('Install app')).toBeNull();
	});

	it.each(['prompt', 'ios', 'in-app', 'menu'] as const)('opens the explanation: %s', (way) => {
		open(way);
		screen.getByRole('button', { name: 'Install' }).click();
		expect(pwa.dialog).toBe(true);
		pwa.dialog = false;
	});
});

describe('SettingsDialog: keep screen on', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		Reflect.deleteProperty(navigator, 'wakeLock');
	});

	it('is offered only where the browser can do it', () => {
		open(undefined);
		expect(screen.queryByLabelText(/Keep screen on/)).toBeNull();
		cleanup();
		Object.defineProperty(navigator, 'wakeLock', { value: {}, configurable: true });
		open(undefined);
		expect(screen.getByLabelText<HTMLInputElement>(/Keep screen on/).checked).toBe(false);
	});
});
