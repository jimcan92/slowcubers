import { describe, expect, it } from 'vitest';
import { featuresFrom } from './features.ts';

describe('featuresFrom', () => {
	it('is timer-only with an empty env', () => {
		expect(featuresFrom({})).toEqual({
			db: false,
			providers: [],
			wca: false,
			testAuth: false,
			turnstileSiteKey: null
		});
	});

	it('lists providers only when both id and secret are set', () => {
		const f = featuresFrom({
			DATABASE_URL: 'postgres://x',
			GOOGLE_CLIENT_ID: 'g',
			GOOGLE_CLIENT_SECRET: 's',
			FACEBOOK_CLIENT_ID: 'f',
			WCA_CLIENT_ID: 'w',
			WCA_CLIENT_SECRET: 'ws'
		});
		expect(f.db).toBe(true);
		expect(f.providers).toEqual(['google']);
		expect(f.wca).toBe(true);
	});

	it('hides providers and WCA without a database', () => {
		const f = featuresFrom({
			GOOGLE_CLIENT_ID: 'g',
			GOOGLE_CLIENT_SECRET: 's',
			WCA_CLIENT_ID: 'w',
			WCA_CLIENT_SECRET: 'ws'
		});
		expect(f.providers).toEqual([]);
		expect(f.wca).toBe(false);
	});

	it('enables test auth only on PGlite', () => {
		expect(featuresFrom({ TEST_AUTH: '1', DATABASE_URL: 'pglite:memory' }).testAuth).toBe(true);
		expect(featuresFrom({ TEST_AUTH: '1', DATABASE_URL: 'postgres://db' }).testAuth).toBe(false);
		expect(featuresFrom({ TEST_AUTH: '1' }).testAuth).toBe(false);
		expect(featuresFrom({ TEST_AUTH: 'true', DATABASE_URL: 'pglite:memory' }).testAuth).toBe(false);
	});

	it('reads the Turnstile site key', () => {
		expect(featuresFrom({ PUBLIC_TURNSTILE_SITE_KEY: ' 0xabc ' }).turnstileSiteKey).toBe('0xabc');
	});
});
