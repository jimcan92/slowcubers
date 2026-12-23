import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// Kit's origin check would 403 Meta's data-deletion POST; hooks.server.ts (isCrossSiteForm) enforces it for every other route.
			csrf: { trustedOrigins: ['*'] },
			// registerWorker() in src/lib/states/pwa.svelte.ts does it, with the version in the URL.
			serviceWorker: { register: false },
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self', 'wasm-unsafe-eval', 'https://challenges.cloudflare.com'],
					'worker-src': ['self', 'blob:'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self', 'data:'],
					'connect-src': ['self'],
					'frame-src': ['https://challenges.cloudflare.com', 'https://www.youtube-nocookie.com'],
					'frame-ancestors': ['none'],
					'base-uri': ['self'],
					'form-action': [
						'self',
						'https://accounts.google.com',
						'https://www.facebook.com',
						'https://www.worldcubeassociation.org'
					],
					'object-src': ['none']
				}
			}
		})
	],
	// The tnoodle-rs scrambler (src/lib/timer/scrambler.worker.ts) is a module worker.
	worker: { format: 'es' },
	// Kept from the cubing.js days: Vite's preload helper touches `document`, which would
	// crash a worker chunk that ever ends up sharing it.
	build: { modulePreload: false }
});
