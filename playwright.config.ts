import { defineConfig, devices } from '@playwright/test';

// Run only through the build queue: ~/.local/bin/safe-build pnpm test:e2e  (after a build)
const PORT = 4317;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const executablePath = process.env.PW_CHROMIUM || undefined;
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
	testDir: 'tests/e2e',
	workers: 1,
	fullyParallel: false,
	retries: 0,
	reporter: [['list']],
	use: { baseURL: ORIGIN, trace: 'off', launchOptions },
	webServer: {
		command: 'node build/index.js',
		url: `${ORIGIN}/api/health`,
		reuseExistingServer: false,
		timeout: 60_000,
		env: {
			HOST: '127.0.0.1',
			PORT: String(PORT),
			ORIGIN,
			DATABASE_URL: 'pglite:memory',
			TEST_AUTH: '1',
			FACEBOOK_CLIENT_SECRET: 'e2e-fb-secret',
			BETTER_AUTH_SECRET: 'e2e-test-secret-not-for-production-0123456789abcdef'
		}
	},
	projects: [
		{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'pixel7', use: { ...devices['Pixel 7'] } },
		{ name: 'iphone14', use: { ...devices['iPhone 14'], browserName: 'chromium' } }
	]
});
