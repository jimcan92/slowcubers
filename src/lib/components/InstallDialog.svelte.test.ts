import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { pwa, type InstallWay } from '#lib/states/pwa.svelte.ts';
import InstallDialog from './InstallDialog.svelte';

function open(way: InstallWay, loggedIn = false) {
	vi.spyOn(pwa, 'install', 'get').mockReturnValue(way);
	pwa.dialog = true;
	render(InstallDialog, { loggedIn });
}

describe('InstallDialog', () => {
	afterEach(() => {
		cleanup();
		pwa.dialog = false;
		vi.restoreAllMocks();
	});

	it('shows the browser prompt only when asked', () => {
		const prompt = vi.spyOn(pwa, 'prompt').mockResolvedValue();
		open('prompt');
		expect(screen.queryAllByRole('listitem')).toHaveLength(0);
		expect(prompt).not.toHaveBeenCalled();
		screen.getByRole('button', { name: 'Install' }).click();
		expect(prompt).toHaveBeenCalledOnce();
	});

	it.each([
		['ios', /Add to Home Screen/, false, true],
		['menu', /Add to Home screen/, false, false],
		['in-app', /Open in browser/, true, true]
	] as const)('explains the steps: %s', (way, text, copies, warns) => {
		open(way);
		expect(screen.getAllByRole('listitem')).toHaveLength(3);
		expect(screen.getByText(text)).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
		expect(!!screen.queryByRole('button', { name: 'Copy link' })).toBe(copies);
		expect(!!screen.queryByText(/without an account/)).toBe(warns);
	});

	it('says nothing about lost solves to a member', () => {
		open('ios', true);
		expect(screen.queryByText(/without an account/)).toBeNull();
	});
});
