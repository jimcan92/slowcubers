import { defineConfig, devices } from '@playwright/test';

// Run only through the build queue: ~/.local/bin/safe-build pnpm test:e2e  (after a build)
const PORT = 4317;
const ORIGIN = `http://127.0.0.1:${PORT}`;
// Mock WCA (tests/mocks/wca-mock.ts); its client id/secret are MOCK_CLIENT_ID/SECRET there.
const WCA_MOCK_PORT = 4319;
const WCA_MOCK = `http://127.0.0.1:${WCA_MOCK_PORT}`;
const executablePath = process.env.PW_CHROMIUM || undefined;
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
	testDir: 'tests/e2e',
	workers: 1,
	fullyParallel: false,
	retries: 0,
	reporter: [['list']],
	use: { baseURL: ORIGIN, trace: 'off', launchOptions },
	webServer: [
		{
			command: 'node_modules/.bin/tsx tests/mocks/wca-mock.ts',
			url: `${WCA_MOCK}/health`,
			reuseExistingServer: false,
			timeout: 30_000,
			env: { WCA_MOCK_PORT: String(WCA_MOCK_PORT) }
		},
		{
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
				BETTER_AUTH_SECRET: 'e2e-test-secret-not-for-production-0123456789abcdef',
				WCA_BASE_URL: WCA_MOCK,
				WCA_CLIENT_ID: 'mock-wca-client',
				WCA_CLIENT_SECRET: 'mock-wca-secret'
			}
		}
	],
	projects: [
		{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'pixel7', use: { ...devices['Pixel 7'] } },
		{ name: 'iphone14', use: { ...devices['iPhone 14'], browserName: 'chromium' } }
	]
});
