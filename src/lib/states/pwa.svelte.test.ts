import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaState, manualInstall } from './pwa.svelte.ts';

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
		['Android Chrome', ANDROID, 5, undefined],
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
		expect(pwa.install).toBeUndefined();
		const { event, prompt } = offer();
		expect(event.defaultPrevented).toBe(true);
		expect(prompt).not.toHaveBeenCalled();
		expect(pwa.install).toBe('prompt');

		await pwa.prompt();
		await pwa.prompt();
		expect(prompt).toHaveBeenCalledOnce();
		expect(pwa.install).toBeUndefined();
	});

	it('ignores a prompt that the browser refuses', async () => {
		const pwa = started();
		offer(vi.fn(() => Promise.reject(new Error('no'))));
		await expect(pwa.prompt()).resolves.toBeUndefined();
	});

	it('offers nothing once installed', () => {
		const pwa = started();
		offer();
		window.dispatchEvent(new Event('appinstalled'));
		expect(pwa.install).toBeUndefined();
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
