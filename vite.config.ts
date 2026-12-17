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
					'frame-src': ['https://challenges.cloudflare.com'],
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
	// cubing.js runs its scramblers in module workers.
	worker: { format: 'es' },
	optimizeDeps: { exclude: ['cubing'] },
	// Vite's preload helper touches `document`, which crashes cubing.js's worker chunks.
	build: { modulePreload: false }
});
