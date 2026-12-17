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
			adapter: adapter()
		})
	],
	// cubing.js runs its scramblers in module workers.
	worker: { format: 'es' },
	optimizeDeps: { exclude: ['cubing'] },
	// Vite's preload helper touches `document`, which crashes cubing.js's worker chunks.
	build: { modulePreload: false }
});
