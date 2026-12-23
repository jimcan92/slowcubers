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

	it('shows the browser prompt only when asked', () => {
		const prompt = vi.spyOn(pwa, 'prompt').mockResolvedValue();
		open('prompt');
		expect(screen.getByText('Install app')).toBeTruthy();
		expect(prompt).not.toHaveBeenCalled();
		screen.getByRole('button', { name: 'Install' }).click();
		expect(prompt).toHaveBeenCalledOnce();
	});

	it.each([
		['ios', 'Tap Share, then Add to Home Screen.'],
		['in-app', 'Open this page in Chrome or Safari to install it.']
	] as const)('explains the steps: %s', (way, text) => {
		open(way);
		expect(screen.getByText('Install app')).toBeTruthy();
		expect(screen.getByText(text)).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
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
