import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { pwa, type InstallWay } from '#lib/states/pwa.svelte.ts';
import { timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import { parseImport } from '#lib/timer/import.ts';
import { leaveSideways } from '#lib/utils/sideways.ts';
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

describe('SettingsDialog: two-hand timer', () => {
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function screens(coarse: boolean) {
		const real = matchMedia;
		vi.stubGlobal('matchMedia', (query: string) =>
			query === '(any-pointer: coarse)'
				? Object.assign(new EventTarget(), { matches: coarse })
				: real(query)
		);
	}

	it('is offered only on touch screens', () => {
		screens(false);
		open(undefined);
		expect(screen.queryByText('Two-hand timer')).toBeNull();
	});

	it('opens in full screen, and closes the settings', async () => {
		screens(true);
		open(undefined);
		const ask = vi.fn(async () => {});
		Object.assign(document.documentElement, { requestFullscreen: ask });
		const link = screen.getByRole('link', { name: 'Open two-hand timer' });
		expect(link.getAttribute('href')).toBe('/two-hand');
		link.addEventListener('click', (e) => e.preventDefault());
		link.click();
		expect(ask).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
		await leaveSideways();
		Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
	});
});

describe('SettingsDialog: typing times', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('is off until switched on, and is saved', async () => {
		open(undefined);
		const toggle = screen.getByLabelText<HTMLInputElement>('Type times instead of timing');
		expect(toggle.checked).toBe(false);
		toggle.click();
		const saved = () => JSON.parse(localStorage.getItem('slowcubers:timer-settings')!).typing;
		expect(saved()).toBe(true);
		toggle.click();
		expect(saved()).toBe(false);
	});
});

describe('SettingsDialog: export', () => {
	let files: Blob[];
	let names: string[];

	beforeEach(async () => {
		[files, names, toasts.items] = [[], [], []];
		vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => `blob:${files.push(b as Blob)}`);
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
			this: HTMLAnchorElement
		) {
			names.push(this.download);
		});
		await timer.setAccount(null);
		open(undefined);
	});
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	const press = () => screen.getByRole('button', { name: 'Export' }).click();

	it('says so when there is nothing', async () => {
		press();
		await vi.waitFor(() => expect(toasts.items).toHaveLength(1));
		expect(toasts.items[0].message).toBe('There are no solves to export yet.');
		expect(files).toEqual([]);
	});

	it('downloads a file that the import reads', async () => {
		const solve = await timer.addSolve({ timeMs: 5000, penalty: 'none', inspectionMs: null }, 'R');
		press();
		await vi.waitFor(() => expect(toasts.items).toHaveLength(1));
		expect(toasts.items[0].message).toBe('Exported 1 solve.');
		expect(names).toEqual([expect.stringMatching(/^slowcubers-\d{4}-\d\d-\d\d\.txt$/)]);
		const { sessions } = parseImport(await files[0].text(), '333');
		expect(sessions[0].solves).toMatchObject([{ timeMs: 5000, scramble: 'R' }]);
		await timer.remove(solve.clientId);
	});

	it('says so when the solves cannot be read', async () => {
		vi.spyOn(timer, 'exportFile').mockRejectedValue(new Error('broken'));
		press();
		await vi.waitFor(() => expect(toasts.items.map((t) => t.kind)).toEqual(['error']));
		expect(files).toEqual([]);
	});
});
