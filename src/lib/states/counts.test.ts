import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceCounts, takeSource } from './counts.ts';
import { pwa } from './pwa.svelte.ts';
import { ui } from './ui.svelte.ts';

const KEY = 'slowcubers:counted';
const fetching = vi.fn<typeof fetch>();
const nav = { onLine: true, webdriver: false } as Record<string, unknown>;
let storage: Record<string, string>;
let page: EventTarget & { visibilityState?: string };

/** What each request told the server. */
const sent = () =>
	fetching.mock.calls.map(([, init]) => JSON.parse(init!.body as string).events as string[]);
const settle = () => vi.advanceTimersByTimeAsync(0);

/** A visit: another page load of the same device. */
async function visit({ solvesBefore = false } = {}) {
	page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	vi.stubGlobal('window', new EventTarget());
	vi.stubGlobal('document', page);
	const counts = new DeviceCounts();
	counts.start();
	await counts.whenReady(async () => solvesBefore);
	return counts;
}

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2026-12-23T10:00:00+08:00') });
	storage = {};
	const methods = {
		getItem: (k: string) => storage[k] ?? null,
		setItem: (k: string, v: string) => void (storage[k] = v)
	};
	// Object.keys() of a real one gives the saved keys only.
	vi.stubGlobal(
		'localStorage',
		new Proxy(methods, {
			ownKeys: () => Object.keys(storage),
			getOwnPropertyDescriptor: (_, k) =>
				k in storage
					? { value: storage[k as string], enumerable: true, configurable: true }
					: undefined
		})
	);
	for (const key of Object.keys(nav)) delete nav[key];
	Object.assign(nav, { onLine: true, webdriver: false });
	vi.stubGlobal('navigator', nav);
	vi.stubGlobal('fetch', fetching);
	fetching.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
	ui.focus = false;
	pwa.standalone = false;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('DeviceCounts', () => {
	it('counts a new device once, then only its first visit of each day', async () => {
		await visit();
		expect(sent()).toEqual([['open', 'new']]);
		await visit();
		expect(sent()).toHaveLength(1);

		vi.setSystemTime(new Date('2026-12-23T23:59:59+08:00'));
		await visit();
		expect(sent()).toHaveLength(1);
		vi.setSystemTime(new Date('2026-12-24T00:00:00+08:00'));
		await visit();
		expect(sent()[1]).toEqual(['open']);
	});

	it('sends no cookies, and remembers only the day and what was counted', async () => {
		await visit();
		expect(fetching.mock.calls[0][0]).toBe('/api/count');
		expect(fetching.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'omit' });
		expect(Object.keys(storage)).toEqual([KEY]);
		expect(JSON.parse(storage[KEY])).toEqual({
			day: '2026-12-23',
			sent: ['open', 'new'],
			waiting: []
		});
	});

	it('knows a device that used the app before, by its settings or its solves', async () => {
		storage['slowcubers:timer-current'] = '{}';
		await visit();
		expect(sent()).toEqual([['open']]);

		storage = {};
		await visit({ solvesBefore: true });
		expect(sent()[1]).toEqual(['open']);
	});

	it('does not take a device for new when its solves cannot be read', async () => {
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('document', new EventTarget());
		const counts = new DeviceCounts();
		counts.start();
		await counts.whenReady(() => Promise.reject(new Error('blocked')));
		expect(sent()).toEqual([['open']]);
	});

	it.each([
		['globalPrivacyControl', true],
		['doNotTrack', '1'],
		['webdriver', true]
	])('sends and saves nothing with navigator.%s', async (key, value) => {
		nav[key] = value;
		pwa.standalone = true;
		const counts = await visit();
		counts.add('solve');
		counts.add('from:qr');
		await settle();
		expect(fetching).not.toHaveBeenCalled();
		expect(storage).toEqual({});
	});

	it('sends nothing when it cannot remember it', async () => {
		vi.stubGlobal('localStorage', {
			getItem: () => null,
			setItem: () => {
				throw new Error('full');
			}
		});
		const counts = await visit();
		counts.add('solve');
		await settle();
		expect(fetching).not.toHaveBeenCalled();
	});

	it('counts solves and links once a day', async () => {
		const counts = await visit();
		for (const metric of ['solve', 'solve', 'from:qr', 'from:qr'] as const) counts.add(metric);
		await settle();
		expect(sent()).toEqual([['open', 'new'], ['solve'], ['from:qr']]);
	});

	it('counts the installed app', async () => {
		pwa.standalone = true;
		await visit();
		expect(sent()).toEqual([['open', 'new', 'installed']]);
	});

	it('waits while the user solves', async () => {
		ui.focus = true;
		const counts = await visit();
		counts.add('solve');
		window.dispatchEvent(new Event('online'));
		page.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(fetching).not.toHaveBeenCalled();
		ui.focus = false;
		await counts.send();
		expect(sent()).toEqual([['open', 'new', 'solve']]);
	});

	it('waits for the timer to load first', async () => {
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('document', new EventTarget());
		const counts = new DeviceCounts();
		counts.start();
		await counts.send();
		expect(fetching).not.toHaveBeenCalled();
	});

	it('tries again when online, on the same day only', async () => {
		nav.onLine = false;
		await visit();
		expect(fetching).not.toHaveBeenCalled();
		nav.onLine = true;
		window.dispatchEvent(new Event('online'));
		await settle();
		expect(sent()).toEqual([['open', 'new']]);

		vi.setSystemTime(new Date('2026-12-24T10:00:00+08:00'));
		nav.onLine = false;
		const counts = await visit();
		counts.add('solve');
		vi.setSystemTime(new Date('2026-12-25T10:00:00+08:00'));
		nav.onLine = true;
		window.dispatchEvent(new Event('online'));
		await settle();
		expect(sent()[1]).toEqual(['open']);
	});

	it('still counts a new device on its next visit that day, when the first could not send', async () => {
		nav.onLine = false;
		await visit();
		nav.onLine = true;
		await visit({ solvesBefore: true });
		expect(sent()).toEqual([['open', 'new']]);
	});

	it.each([
		['no answer', () => Promise.reject(new TypeError('offline'))],
		['a busy server', async () => new Response(null, { status: 429 })]
	])('keeps the counts after %s, without an error', async (_, answer) => {
		fetching.mockImplementationOnce(answer);
		const counts = await visit();
		expect(JSON.parse(storage[KEY]).waiting).toEqual(['open', 'new']);
		await counts.send();
		await counts.send();
		expect(sent()).toEqual([
			['open', 'new'],
			['open', 'new']
		]);
	});

	it('does not send the same from two tabs', async () => {
		let answer = (_: Response) => {};
		fetching.mockReturnValueOnce(new Promise((done) => (answer = done)));
		const first = visit();
		await settle();
		await visit();
		answer(new Response(null, { status: 204 }));
		await first;
		expect(fetching).toHaveBeenCalledTimes(1);
	});

	it('counts an app left open again when it is seen on a new day', async () => {
		await visit();
		vi.setSystemTime(new Date('2026-12-24T08:00:00+08:00'));
		page.visibilityState = 'hidden';
		page.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(sent()).toHaveLength(1);
		page.visibilityState = 'visible';
		page.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(sent()[1]).toEqual(['open']);
	});
});

describe('takeSource', () => {
	const at = (path: string) => new URL(`https://slowcubers.test${path}`);

	it('gives the source, and the URL with only that removed', () => {
		const taken = takeSource(at('/stats?from=fb-group&event=222#top'));
		expect(taken?.metric).toBe('from:fb-group');
		expect(taken?.clean.href).toBe('https://slowcubers.test/stats?event=222#top');
	});

	it('leaves other URLs alone', () => {
		expect(takeSource(at('/'))).toBeNull();
		expect(takeSource(at('/?from=somewhere'))).toBeNull();
	});
});
