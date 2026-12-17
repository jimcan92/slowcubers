import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
	authorizeUrl,
	challengeS256,
	createVerifier,
	disputeCookieSchema,
	fetchWcaMe,
	oauthCookieSchema,
	randomToken,
	redirectUri,
	signValue,
	verifyValue,
	WcaUnreachableError
} from './oauth.ts';

const saved = { ...process.env };
afterEach(() => {
	process.env = { ...saved };
});

const cfg = { baseUrl: 'https://wca.test', clientId: 'cid', clientSecret: 'secret' };

describe('PKCE', () => {
	it('verifier is 43 unreserved chars and the challenge is base64url(sha256)', () => {
		const v = createVerifier();
		expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
		const expected = createHash('sha256').update(v).digest('base64url');
		expect(challengeS256(v)).toBe(expected);
		// RFC 7636 appendix B example
		expect(challengeS256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
			'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
		);
	});

	it('random tokens differ', () => {
		expect(randomToken()).not.toBe(randomToken());
	});

	it('authorize URL carries scope public, state and the S256 challenge', () => {
		const url = new URL(
			authorizeUrl(cfg, { state: 'st', verifier: 'v'.repeat(43), redirectUri: 'https://x/cb' })
		);
		expect(url.origin + url.pathname).toBe('https://wca.test/oauth/authorize');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			response_type: 'code',
			client_id: 'cid',
			redirect_uri: 'https://x/cb',
			scope: 'public',
			state: 'st',
			code_challenge: challengeS256('v'.repeat(43)),
			code_challenge_method: 'S256'
		});
	});

	it('redirect URI uses ORIGIN, never /api/auth', () => {
		process.env.ORIGIN = 'https://cubers.jimcan.net';
		expect(redirectUri('http://127.0.0.1:3007')).toBe('https://cubers.jimcan.net/me/wca/callback');
		delete process.env.ORIGIN;
		delete process.env.BETTER_AUTH_URL;
		expect(redirectUri('http://localhost:5173')).toBe('http://localhost:5173/me/wca/callback');
	});
});

describe('signed state cookie', () => {
	const data = { state: 's'.repeat(32), verifier: 'v'.repeat(43), userId: 'u1' };

	it('round-trips before expiry', () => {
		const v = signValue('wca_oauth', data, 600, 1_000);
		expect(verifyValue('wca_oauth', v, oauthCookieSchema, 2_000)).toEqual(data);
	});

	it('rejects expired, tampered, other-purpose and malformed values', () => {
		const v = signValue('wca_oauth', data, 600, 1_000);
		expect(verifyValue('wca_oauth', v, oauthCookieSchema, 1_000 + 600_001)).toBeNull();
		const [payload, mac] = v.split('.');
		const forged = Buffer.from(JSON.stringify({ ...data, userId: 'u2', exp: 9e15 })).toString(
			'base64url'
		);
		expect(verifyValue('wca_oauth', `${forged}.${mac}`, oauthCookieSchema, 2_000)).toBeNull();
		expect(verifyValue('wca_dispute', v, oauthCookieSchema, 2_000)).toBeNull();
		expect(verifyValue('wca_oauth', payload, oauthCookieSchema, 2_000)).toBeNull();
		expect(verifyValue('wca_oauth', undefined, oauthCookieSchema)).toBeNull();
		expect(verifyValue('wca_oauth', 'x.y', oauthCookieSchema)).toBeNull();
	});

	it('changing the secret invalidates cookies', () => {
		process.env.BETTER_AUTH_SECRET = 'one-secret-0123456789012345678901234567';
		const v = signValue('wca_dispute', { userId: 'u', wcaId: '2019DELA01', wcaUserId: 5 }, 60);
		expect(verifyValue('wca_dispute', v, disputeCookieSchema)).not.toBeNull();
		process.env.BETTER_AUTH_SECRET = 'two-secret-0123456789012345678901234567';
		expect(verifyValue('wca_dispute', v, disputeCookieSchema)).toBeNull();
	});
});

describe('fetchWcaMe', () => {
	const input = { code: 'c', verifier: 'v'.repeat(43), redirectUri: 'https://x/cb' };

	it('exchanges the code and reads /me', async () => {
		const calls: [string, RequestInit | undefined][] = [];
		const fake = (async (url: string, init?: RequestInit) => {
			calls.push([url, init]);
			if (url.endsWith('/oauth/token')) return Response.json({ access_token: 'tok' });
			return Response.json({
				me: { id: 42, wca_id: '2019DELA01', name: 'Ana', country_iso2: 'PH', email: 'x@y' }
			});
		}) as typeof fetch;
		const me = await fetchWcaMe(cfg, input, fake);
		expect(me).toEqual({ id: 42, wcaId: '2019DELA01', name: 'Ana', countryIso2: 'PH' });
		const body = new URLSearchParams(String(calls[0][1]?.body));
		expect(body.get('code_verifier')).toBe(input.verifier);
		expect(body.get('redirect_uri')).toBe(input.redirectUri);
		expect(body.get('grant_type')).toBe('authorization_code');
		expect((calls[1][1]?.headers as Record<string, string>).authorization).toBe('Bearer tok');
	});

	it('maps a missing WCA ID to null', async () => {
		const fake = (async (url: string) =>
			url.endsWith('/oauth/token')
				? Response.json({ access_token: 't' })
				: Response.json({ me: { id: 1, wca_id: null, name: 'N' } })) as typeof fetch;
		expect((await fetchWcaMe(cfg, input, fake)).wcaId).toBeNull();
	});

	it('network errors, 5xx and junk are "unreachable"', async () => {
		const cases: (typeof fetch)[] = [
			(async () => {
				throw new TypeError('fetch failed');
			}) as typeof fetch,
			(async () => new Response('down', { status: 503 })) as typeof fetch,
			(async () => new Response('not json')) as typeof fetch,
			(async () => Response.json({ nope: 1 })) as typeof fetch
		];
		for (const fake of cases) {
			await expect(fetchWcaMe(cfg, input, fake)).rejects.toBeInstanceOf(WcaUnreachableError);
		}
	});
});
