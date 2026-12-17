/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `slowcubers-${version}`;
const SHELL = '/';
// Manifest paths are relative to the base path ("_app/immutable/…"); fetch events carry
// absolute pathnames, so resolve them against the worker's own URL.
const PRECACHE = [...immutable, ...assets].map((f) => new URL(f.path, self.location.href).pathname);

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(PRECACHE);
			try {
				const res = await fetch(SHELL, { credentials: 'same-origin' });
				if (res.ok && !res.redirected) await cache.put(SHELL, res);
			} catch {
				// The shell is cached on the next online visit instead.
			}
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

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

	if (req.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE);
				try {
					const res = await fetch(req);
					if (url.pathname === SHELL && res.ok && !res.redirected)
						await cache.put(SHELL, res.clone());
					return res;
				} catch {
					return (
						(await cache.match(url.pathname)) ?? (await cache.match(SHELL)) ?? Response.error()
					);
				}
			})()
		);
		return;
	}

	// Client-rendered pages fetch layout data here; keep the last copy for offline reloads.
	if (url.pathname === '/__data.json') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE);
				try {
					const res = await fetch(req);
					if (res.ok) await cache.put(url.pathname, res.clone());
					return res;
				} catch {
					return (await cache.match(url.pathname)) ?? Response.error();
				}
			})()
		);
		return;
	}

	if (PRECACHE.includes(url.pathname)) {
		event.respondWith(
			(async () => (await caches.match(url.pathname, { cacheName: CACHE })) ?? fetch(req))()
		);
	}
});
