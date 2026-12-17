import { env } from './env.ts';

export type Provider = 'google' | 'facebook';

export interface Features {
	db: boolean;
	providers: Provider[];
	wca: boolean;
	testAuth: boolean;
	turnstileSiteKey: string | null;
}

type Env = Record<string, string | undefined>;

const both = (env: Env, a: string, b: string) => !!env[a]?.trim() && !!env[b]?.trim();

export function featuresFrom(env: Env): Features {
	const providers: Provider[] = [];
	if (both(env, 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')) providers.push('google');
	if (both(env, 'FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET')) providers.push('facebook');
	const db = !!env.DATABASE_URL?.trim();
	return {
		db,
		providers: db ? providers : [],
		wca: db && both(env, 'WCA_CLIENT_ID', 'WCA_CLIENT_SECRET'),
		testAuth: env.TEST_AUTH === '1' && !!env.DATABASE_URL?.startsWith('pglite:'),
		turnstileSiteKey: env.PUBLIC_TURNSTILE_SITE_KEY?.trim() || null
	};
}

export function getFeatures(): Features {
	return featuresFrom(env);
}
