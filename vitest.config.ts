import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
	viteConfig,
	defineConfig({
		test: {
			coverage: { provider: 'v8', include: ['src/lib/**'] },
			projects: [
				{
					extends: true,
					test: {
						name: 'unit',
						environment: 'node',
						include: ['src/**/*.test.ts'],
						exclude: ['src/**/*.svelte.test.ts', 'src/**/*.int.test.ts']
					}
				},
				{
					extends: true,
					resolve: { conditions: ['browser'] },
					test: {
						name: 'component',
						environment: 'happy-dom',
						include: ['src/**/*.svelte.test.ts'],
						setupFiles: ['./tests/setup/component.ts']
					}
				},
				{
					extends: true,
					test: {
						name: 'integration',
						environment: 'node',
						include: ['tests/integration/**/*.int.test.ts', 'src/**/*.int.test.ts'],
						pool: 'forks',
						fileParallelism: false,
						testTimeout: 30_000,
						hookTimeout: 60_000
					}
				}
			]
		}
	})
);
