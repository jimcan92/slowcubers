/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `slowcubers-${version}`;
const SHELL = '/';
/** Pages that work offline. None is server-rendered, so the shell is right for all of them. */
const OFFLINE_PAGES = [SHELL, '/stats', '/algs', '/practice', '/more', '/cube', '/two-hand'];
/**
 * What those pages load at start: `<page>/__data.json?x-sveltekit-invalidated=…`. Only the root
 * layout has a server load, so the answer is the same for all and one copy serves them all.
 */
const DATA = '/__data.json';
const DATA_PATHS = [
	DATA,
	'/stats/__data.json',
	'/algs/__data.json',
	'/practice/__data.json',
	'/more/__data.json',
	'/cube/__data.json',
	'/two-hand/__data.json'
];
/** The same data for a logged-out visitor: the fallback once the member's copy is dropped. */
const DATA_ANONYMOUS = `${DATA}?anonymous`;
// Manifest paths are relative to the base path ("_app/immutable/…"); fetch events carry
// absolute pathnames, so resolve them against the worker's own URL.
const PRECACHE = [...immutable, ...assets].map((f) => new URL(f.path, self.location.href).pathname);

/** Goes up when the login may have changed: answers requested before that are not saved. */
let epoch = 0;

/** Save an answer to a data request. Kit also sends redirects, errors and "skip" with status 200. */
async function saveData(res: Response, key: string, requestedAt: number) {
	if (!res.ok) return;
	const text = await res.text();
	const usable = text.startsWith('{"type":"data","nodes":[{"type":"data"');
	if (requestedAt !== epoch) return;
	const cache = await caches.open(CACHE);
	if (usable) await cache.put(key, new Response(text, { headers: res.headers }));
	// The server no longer gives this visitor the page (say, the account was deleted elsewhere).
	else await cache.delete(key);
}

async function refreshData(key = DATA, credentials: RequestCredentials = 'same-origin') {
	const requestedAt = epoch;
	try {
		await saveData(await fetch(DATA, { credentials }), key, requestedAt);
	} catch {
		// Offline: the next online visit saves it.
	}
}

async function saveShell() {
	try {
		// Without cookies: the shell holds no user data, and members may be redirected away from it.
		const res = await fetch(SHELL, { credentials: 'omit' });
		if (res.ok && !res.redirected) await (await caches.open(CACHE)).put(SHELL, res);
	} catch {
		// The shell is cached on the next online visit instead.
	}
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(PRECACHE);
			await Promise.all([saveShell(), refreshData(), refreshData(DATA_ANONYMOUS, 'omit')]);
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})()
	);
});

/** Form actions and the auth API can log in or out: drop the member's copy, then get it again. */
async function mutate(event: FetchEvent) {
	const res = await fetch(event.request);
	epoch++;
	try {
		await (await caches.open(CACHE)).delete(DATA);
		event.waitUntil(refreshData());
	} catch {
		// The request itself went through: a storage problem must not make it look failed.
	}
	return res;
}

async function navigate(event: FetchEvent, pathname: string) {
	const cache = await caches.open(CACHE);
	try {
		const res = await fetch(event.request);
		if (pathname === SHELL && res.ok && !res.redirected) await cache.put(SHELL, res.clone());
		// Server-rendered pages do not request the data themselves, but the login may have changed.
		if (res.ok && !OFFLINE_PAGES.includes(pathname)) event.waitUntil(refreshData());
		return res;
	} catch {
		// The shell links its files relative to the top level, so it cannot stand in for deeper pages.
		if (!OFFLINE_PAGES.includes(pathname))
			return Response.redirect(new URL(`${SHELL}?notice=offline`, self.location.href), 302);
		return (await cache.match(SHELL)) ?? Response.error();
	}
}

async function layoutData(event: FetchEvent) {
	const requestedAt = epoch;
	try {
		const res = await fetch(event.request);
		event.waitUntil(saveData(res.clone(), DATA, requestedAt));
		return res;
	} catch {
		const cache = await caches.open(CACHE);
		return (await cache.match(DATA)) ?? (await cache.match(DATA_ANONYMOUS)) ?? Response.error();
	}
}

self.addEventListener('fetch', (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	const api = url.pathname.startsWith('/api/');

	if (req.method === 'POST') {
		if (!api || url.pathname.startsWith('/api/auth/')) event.respondWith(mutate(event));
		return;
	}
	if (req.method !== 'GET' || api) return;

	if (req.mode === 'navigate') event.respondWith(navigate(event, url.pathname));
	else if (DATA_PATHS.includes(url.pathname)) event.respondWith(layoutData(event));
	else if (PRECACHE.includes(url.pathname)) {
		event.respondWith(
			(async () => (await caches.match(url.pathname, { cacheName: CACHE })) ?? fetch(req))()
		);
	}
});
