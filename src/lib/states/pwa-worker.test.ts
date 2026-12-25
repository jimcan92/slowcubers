// src/service-worker.ts with a fake cache and network.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://cubers.test';
type Handler = (event: unknown) => void;
const handlers: Record<string, Handler> = {};

vi.mock('$app/env', () => ({ version: 'v2' }));
vi.mock('$app/manifest', () => ({
	immutable: [{ path: '_app/immutable/a.js' }],
	assets: [{ path: 'manifest.webmanifest' }]
}));
vi.mock('$app/service-worker', () => ({
	self: {
		location: new URL('https://cubers.test/service-worker.js?v=v2'),
		addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
		skipWaiting: async () => {},
		clients: { claim: async () => {} }
	}
}));

const path = (key: string | Request) => {
	const url = new URL(typeof key === 'string' ? key : key.url, ORIGIN);
	return url.pathname + url.search;
};

class FakeCache {
	items = new Map<string, Response>();
	async match(key: string) {
		return this.items.get(path(key))?.clone();
	}
	async put(key: string, res: Response) {
		this.items.set(path(key), res);
	}
	async delete(key: string) {
		return this.items.delete(path(key));
	}
	async addAll(keys: string[]) {
		for (const key of keys) await this.put(key, new Response(`file ${key}`));
	}
}

let stores: Map<string, FakeCache>;
let online: boolean;
let user: string | null;
/** Data answers wait for this, to test requests that overlap a logout. */
let gate: Promise<void>;

const dataFor = (name: string | null) =>
	JSON.stringify({ type: 'data', nodes: [{ type: 'data', data: [name], uses: {} }, null] });

async function network(input: string | Request, init?: RequestInit) {
	if (!online) throw new TypeError('offline');
	const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
	const method = typeof input === 'string' ? 'GET' : input.method;
	const who = init?.credentials === 'omit' ? null : user;
	if (method === 'POST') {
		if (url.search === '?/revokeAll' || url.pathname === '/api/auth/sign-out') user = null;
		return new Response(null, { status: 303, headers: { location: '/login' } });
	}
	if (url.pathname.endsWith('/__data.json')) {
		const body =
			who === 'deleted'
				? '{"type":"redirect","status":303,"location":"/me/restore"}'
				: dataFor(who);
		await gate;
		return new Response(body, { headers: { 'content-type': 'application/json' } });
	}
	return new Response(`page ${url.pathname} for ${who}`);
}

/** Send a request through the worker; undefined when it leaves the request to the browser. */
async function send(url: string, { method = 'GET', mode = 'cors' } = {}) {
	const request = new Request(ORIGIN + url, { method });
	Object.defineProperty(request, 'mode', { value: mode });
	let answer: Promise<Response> | undefined;
	const work: Promise<unknown>[] = [];
	handlers.fetch({
		request,
		respondWith: (p: Promise<Response>) => (answer = p),
		waitUntil: (p: Promise<unknown>) => work.push(p)
	});
	const res = await answer;
	await Promise.all(work);
	return res;
}
const open = (url: string) => send(url, { mode: 'navigate' });
const data = async (page: string) =>
	(await send(`${page}__data.json?x-sveltekit-invalidated=11`))!.text();

async function lifecycle(type: 'install' | 'activate') {
	let done: Promise<unknown> | undefined;
	handlers[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
	await done;
}

beforeEach(async () => {
	stores = new Map();
	online = true;
	user = null;
	gate = Promise.resolve();
	vi.stubGlobal('fetch', vi.fn(network));
	vi.stubGlobal('caches', {
		open: async (name: string) => {
			if (!stores.has(name)) stores.set(name, new FakeCache());
			return stores.get(name)!;
		},
		keys: async () => [...stores.keys()],
		delete: async (name: string) => stores.delete(name),
		match: async (key: string, { cacheName }: { cacheName: string }) =>
			stores.get(cacheName)?.match(key)
	});
	await import('../../service-worker.ts');
});

const saved = () => [...stores.get('slowcubers-v2')!.items.keys()].sort();

describe('service worker', () => {
	it('is ready for offline use after the install alone', async () => {
		user = 'ana';
		await lifecycle('install');
		online = false;
		for (const page of [
			'/',
			'/stats',
			'/algs?set=pll',
			'/practice?case=pll-t',
			'/more',
			'/cube',
			'/two-hand'
		]) {
			expect(await (await open(page))!.text()).toBe('page / for null');
		}
		expect(await data('/')).toBe(dataFor('ana'));
		for (const page of ['/stats/', '/algs/', '/practice/', '/more/', '/cube/', '/two-hand/']) {
			expect(await data(page)).toBe(dataFor('ana'));
		}
		expect(await (await send('/_app/immutable/a.js'))!.text()).toBe('file /_app/immutable/a.js');
	});

	it('removes the caches of older versions', async () => {
		await caches.open('slowcubers-v1');
		await lifecycle('install');
		await lifecycle('activate');
		expect([...stores.keys()]).toEqual(['slowcubers-v2']);
	});

	it('saves only the shell, the layout data and the static files', async () => {
		user = 'ana';
		await lifecycle('install');
		const before = saved();
		expect(before).toEqual([
			'/',
			'/__data.json',
			'/__data.json?anonymous',
			'/_app/immutable/a.js',
			'/manifest.webmanifest'
		]);
		for (const page of ['/me/settings', '/admin', '/mod', '/store', '/u/ana']) {
			await open(page);
			expect(await send(`${page}/__data.json`)).toBeUndefined();
		}
		expect(await send('/api/solves')).toBeUndefined();
		expect(await send('/api/solves/sync', { method: 'POST' })).toBeUndefined();
		expect(saved()).toEqual(before);
	});

	it.each(['/me/settings', '/admin', '/terms', '/nope/deep/er'])(
		'offline, %s goes to the timer',
		async (page) => {
			await lifecycle('install');
			online = false;
			const res = await open(page);
			expect(res!.status).toBe(302);
			expect(res!.headers.get('location')).toBe(`${ORIGIN}/?notice=offline`);
		}
	);

	it.each(['/me/settings?/revokeAll', '/api/auth/sign-out'])(
		'forgets the member after %s, even with no connection right after',
		async (url) => {
			user = 'ana';
			await lifecycle('install');
			vi.mocked(fetch).mockImplementationOnce(async (input) => {
				const res = await network(input as Request);
				online = false;
				return res;
			});
			expect((await send(url, { method: 'POST' }))!.status).toBe(303);
			expect(await data('/')).toBe(dataFor(null));
			expect(await data('/stats/')).toBe(dataFor(null));
		}
	);

	it('does not save an answer from before the logout', async () => {
		user = 'ana';
		await lifecycle('install');
		let release = () => {};
		gate = new Promise((resolve) => (release = resolve));
		const early = data('/');
		const logout = send('/me/settings?/revokeAll', { method: 'POST' });
		await vi.waitFor(() => expect(user).toBeNull());
		await vi.waitFor(() => expect(saved()).not.toContain('/__data.json'));
		release();
		await Promise.all([early, logout]);
		online = false;
		expect(await data('/')).toBe(dataFor(null));
	});

	it('notices a login or logout on the next server-rendered page', async () => {
		await lifecycle('install');
		user = 'ana';
		await open('/me/settings');
		user = null;
		online = false;
		expect(await data('/')).toBe(dataFor('ana'));
		online = true;
		await open('/login');
		online = false;
		expect(await data('/')).toBe(dataFor(null));
	});

	it('never saves a redirect answer, and drops the copy it replaces', async () => {
		user = 'ana';
		await lifecycle('install');
		user = 'deleted';
		expect(await data('/')).toContain('redirect');
		online = false;
		expect(await data('/')).toBe(dataFor(null));
	});
});
