import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaState, manualInstall, registerWorker } from './pwa.svelte.ts';

const app = vi.hoisted(() => ({ dev: false, version: '17 a' }));
vi.mock('$app/env', () => app);

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID =
	'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

describe('manualInstall', () => {
	it.each([
		['iPhone Safari', IPHONE, 5, 'ios'],
		['iPad that says it is a Mac', MAC, 5, 'ios'],
		['Mac', MAC, 0, undefined],
		['Android Chrome', ANDROID, 5, 'menu'],
		[
			'Android Firefox',
			'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
			5,
			'menu'
		],
		['Facebook on iPhone', `${IPHONE} [FBAN/FBIOS;FBAV/480.0]`, 5, 'in-app'],
		['Messenger on Android', `${ANDROID} [FB_IAB/Orca-Android;FBAV/480.0;]`, 5, 'in-app'],
		['Instagram on iPhone', `${IPHONE} Instagram 350.0`, 5, 'in-app']
	])('%s', (_, ua, touch, way) => {
		expect(manualInstall(ua, touch)).toBe(way);
	});
});

describe('PwaState', () => {
	const persist = vi.fn(() => Promise.resolve(true));
	let matches = false;
	let displayChanged = () => {};

	beforeEach(() => {
		matches = false;
		persist.mockClear();
		vi.stubGlobal('navigator', {
			userAgent: ANDROID,
			maxTouchPoints: 5,
			storage: { persist }
		});
		vi.spyOn(window, 'matchMedia').mockImplementation(
			() =>
				({
					get matches() {
						return matches;
					},
					addEventListener: (_: string, fn: () => void) => (displayChanged = fn)
				}) as unknown as MediaQueryList
		);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function started() {
		const pwa = new PwaState();
		pwa.start();
		return pwa;
	}
	function offer(prompt = vi.fn(() => Promise.resolve())) {
		const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });
		window.dispatchEvent(event);
		return { event, prompt };
	}

	it('keeps the prompt for later, and uses it once', async () => {
		const pwa = started();
		// Chrome is silent: the steps.
		expect(pwa.install).toBe('menu');
		const { event, prompt } = offer();
		expect(event.defaultPrevented).toBe(true);
		expect(prompt).not.toHaveBeenCalled();
		expect(pwa.install).toBe('prompt');

		await pwa.prompt();
		await pwa.prompt();
		expect(prompt).toHaveBeenCalledOnce();
		expect(pwa.install).toBe('menu');
	});

	it('hides the buttons for good when asked, but can still install', () => {
		const pwa = started();
		offer();
		expect(pwa.offered).toBe(true);
		pwa.dialog = true;
		pwa.hide();
		expect([pwa.offered, pwa.dialog, pwa.install]).toEqual([false, false, 'prompt']);
		const later = started();
		offer();
		expect([later.offered, later.install]).toEqual([false, 'prompt']);
		localStorage.removeItem('slowcubers:install-hidden');
	});

	it('ignores a prompt that the browser refuses', async () => {
		const pwa = started();
		offer(vi.fn(() => Promise.reject(new Error('no'))));
		await expect(pwa.prompt()).resolves.toBeUndefined();
	});

	it('offers nothing once installed', () => {
		const pwa = started();
		offer();
		pwa.dialog = true;
		window.dispatchEvent(new Event('appinstalled'));
		expect(pwa.install).toBeUndefined();
		expect([pwa.offered, pwa.dialog]).toEqual([false, false]);
		// Uninstalled again: Chrome tells.
		offer();
		expect(pwa.install).toBe('prompt');
	});

	it('asks to keep the storage once, only as an installed app', () => {
		const pwa = started();
		expect(persist).not.toHaveBeenCalled();
		offer();
		for (matches of [true, false, true]) displayChanged();
		expect(pwa.standalone).toBe(true);
		expect(pwa.install).toBeUndefined();
		expect(persist).toHaveBeenCalledOnce();
	});

	it('knows an iOS home screen app, and lives without storage.persist', () => {
		vi.stubGlobal('navigator', { userAgent: IPHONE, maxTouchPoints: 5, standalone: true });
		const pwa = started();
		expect(pwa.standalone).toBe(true);
		expect(pwa.install).toBeUndefined();
	});

	it('ignores a failing storage.persist', async () => {
		persist.mockRejectedValueOnce(new Error('no'));
		matches = true;
		expect(started().standalone).toBe(true);
		await Promise.resolve();
	});
});

describe('registerWorker', () => {
	const register = vi.fn(() => Promise.resolve());

	beforeEach(() => {
		app.dev = false;
		register.mockReset().mockResolvedValue();
		vi.stubGlobal('navigator', { serviceWorker: { register } });
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('has the version in the URL, so a cached worker of an older one is never used', () => {
		vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
		registerWorker();
		expect(register).toHaveBeenCalledExactlyOnceWith('/service-worker.js?v=17%20a', {
			type: 'module'
		});
	});

	it('waits for the page to load', () => {
		vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
		registerWorker();
		expect(register).not.toHaveBeenCalled();
		window.dispatchEvent(new Event('load'));
		expect(register).toHaveBeenCalledOnce();
	});

	it('does nothing in development or without support', () => {
		vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
		app.dev = true;
		registerWorker();
		app.dev = false;
		vi.stubGlobal('navigator', {});
		registerWorker();
		expect(register).not.toHaveBeenCalled();
	});

	// An unhandled rejection would fail the run.
	it('ignores a browser that refuses', async () => {
		vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
		register.mockRejectedValue(new Error('no'));
		registerWorker();
		await new Promise((resolve) => setTimeout(resolve));
		expect(register).toHaveBeenCalledOnce();
	});
});
