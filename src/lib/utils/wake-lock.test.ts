import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Lock = { release: ReturnType<typeof vi.fn>; addEventListener: ReturnType<typeof vi.fn> };

function fakeLock(): Lock & { drop: () => void } {
	const listeners: (() => void)[] = [];
	const lock = {
		release: vi.fn(async () => {}),
		addEventListener: vi.fn((_type: string, fn: () => void) => listeners.push(fn)),
		drop: () => listeners.forEach((fn) => fn())
	};
	return lock;
}

let doc: EventTarget & { visibilityState: string };

async function load() {
	vi.resetModules();
	return (await import('./wake-lock.ts')).keepAwake;
}

beforeEach(() => {
	doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	vi.stubGlobal('document', doc);
});

afterEach(() => vi.unstubAllGlobals());

describe('keepAwake', () => {
	it('requests a screen lock when on and releases it when off', async () => {
		const lock = fakeLock();
		const request = vi.fn(async () => lock);
		vi.stubGlobal('navigator', { wakeLock: { request } });
		const keepAwake = await load();

		await keepAwake(true);
		expect(request).toHaveBeenCalledWith('screen');
		await keepAwake(true);
		expect(request).toHaveBeenCalledTimes(1);

		await keepAwake(false);
		expect(lock.release).toHaveBeenCalledTimes(1);
	});

	it('asks again when the page becomes visible while still on', async () => {
		const first = fakeLock();
		const second = fakeLock();
		const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
		vi.stubGlobal('navigator', { wakeLock: { request } });
		const keepAwake = await load();

		await keepAwake(true);
		// The browser drops the lock when the tab is hidden.
		doc.visibilityState = 'hidden';
		first.drop();
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(request).toHaveBeenCalledTimes(1);

		doc.visibilityState = 'visible';
		doc.dispatchEvent(new Event('visibilitychange'));
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));

		await keepAwake(false);
		expect(second.release).toHaveBeenCalledTimes(1);
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('releases a lock that arrives after it was switched off', async () => {
		const lock = fakeLock();
		let resolve!: (l: Lock) => void;
		const request = vi.fn(() => new Promise<Lock>((r) => (resolve = r)));
		vi.stubGlobal('navigator', { wakeLock: { request } });
		const keepAwake = await load();

		const on = keepAwake(true);
		await keepAwake(false);
		resolve(lock);
		await on;
		expect(lock.release).toHaveBeenCalledTimes(1);
	});

	it('does nothing and never throws when unsupported or refused', async () => {
		vi.stubGlobal('navigator', {});
		let keepAwake = await load();
		await expect(keepAwake(true)).resolves.toBeUndefined();
		await expect(keepAwake(false)).resolves.toBeUndefined();

		const request = vi.fn(async () => {
			throw new DOMException('denied', 'NotAllowedError');
		});
		vi.stubGlobal('navigator', { wakeLock: { request } });
		keepAwake = await load();
		await expect(keepAwake(true)).resolves.toBeUndefined();
		expect(request).toHaveBeenCalledTimes(1);
		await expect(keepAwake(false)).resolves.toBeUndefined();
	});
});
