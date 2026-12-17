import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../env.ts';

/**
 * Minimal OAuth 2 authorization-code client (PKCE S256) for the WCA claim.
 * WCA is never a login method and its token is never stored: it is used once for /api/v0/me.
 */

export const WCA_DEFAULT_BASE = 'https://www.worldcubeassociation.org';
export const WCA_TIMEOUT_MS = 10_000;
export const OAUTH_COOKIE = 'wca_oauth';
export const DISPUTE_COOKIE = 'wca_dispute';
export const OAUTH_TTL_S = 10 * 60;
export const DISPUTE_TTL_S = 30 * 60;
export const COOKIE_PATH = '/me/wca';

const DEV_SECRET = 'slowcubers-dev-wca-cookie-secret-0123456789';

export interface WcaConfig {
	baseUrl: string;
	clientId: string;
	clientSecret: string;
}

/** WCA OAuth settings, or null when the app isn't configured. */
export function wcaConfig(): WcaConfig | null {
	const clientId = env.WCA_CLIENT_ID?.trim();
	const clientSecret = env.WCA_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) return null;
	return { baseUrl: wcaBaseUrl(), clientId, clientSecret };
}

export function wcaBaseUrl(): string {
	return (env.WCA_BASE_URL?.trim() || WCA_DEFAULT_BASE).replace(/\/+$/, '');
}

export function redirectUri(requestOrigin: string): string {
	const origin = (env.ORIGIN || env.BETTER_AUTH_URL || requestOrigin).replace(/\/+$/, '');
	return `${origin}/me/wca/callback`;
}

// ---------------------------------------------------------------- PKCE + state

const b64url = (buf: Buffer) => buf.toString('base64url');

export function randomToken(bytes = 32): string {
	return b64url(randomBytes(bytes));
}

/** RFC 7636 code verifier: 43 chars from the unreserved set. */
export function createVerifier(): string {
	return randomToken(32);
}

export function challengeS256(verifier: string): string {
	return b64url(createHash('sha256').update(verifier, 'ascii').digest());
}

// ---------------------------------------------------------------- signed cookies

function secret(): string {
	if (env.BETTER_AUTH_SECRET) return env.BETTER_AUTH_SECRET;
	if (process.env.NODE_ENV === 'production') throw new Error('BETTER_AUTH_SECRET is not set');
	return DEV_SECRET;
}

function mac(purpose: string, payload: string): string {
	return createHmac('sha256', secret()).update(`${purpose}.${payload}`).digest('base64url');
}

/** `payload.mac` with an expiry inside the payload; the purpose keeps cookies non-interchangeable. */
export function signValue(purpose: string, data: object, ttlS: number, now = Date.now()): string {
	const payload = b64url(Buffer.from(JSON.stringify({ ...data, exp: now + ttlS * 1000 })));
	return `${payload}.${mac(purpose, payload)}`;
}

export function verifyValue<T extends z.ZodType>(
	purpose: string,
	value: string | undefined,
	schema: T,
	now = Date.now()
): z.infer<T> | null {
	if (!value) return null;
	const dot = value.indexOf('.');
	if (dot < 1) return null;
	const payload = value.slice(0, dot);
	const given = Buffer.from(value.slice(dot + 1));
	const expected = Buffer.from(mac(purpose, payload));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
	let data: unknown;
	try {
		data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
	} catch {
		return null;
	}
	const exp = (data as { exp?: unknown })?.exp;
	if (typeof exp !== 'number' || exp <= now) return null;
	const parsed = schema.safeParse(data);
	return parsed.success ? parsed.data : null;
}

export const oauthCookieSchema = z.object({
	state: z.string().min(20).max(100),
	verifier: z.string().min(43).max(128),
	userId: z.string().min(1).max(200)
});
export type OauthCookie = z.infer<typeof oauthCookieSchema>;

export const WCA_ID_RE = /^[0-9]{4}[A-Z]{4}[0-9]{2}$/;

export const disputeCookieSchema = z.object({
	userId: z.string().min(1).max(200),
	wcaId: z.string().regex(WCA_ID_RE),
	wcaUserId: z.number().int().positive()
});
export type DisputeCookie = z.infer<typeof disputeCookieSchema>;

export function cookieOptions(maxAge: number) {
	const secure = !!(env.ORIGIN || env.BETTER_AUTH_URL)?.startsWith('https://');
	return { path: COOKIE_PATH, httpOnly: true, sameSite: 'lax' as const, secure, maxAge };
}

// ---------------------------------------------------------------- the flow

export function authorizeUrl(
	cfg: WcaConfig,
	params: { state: string; verifier: string; redirectUri: string }
): string {
	const url = new URL(`${cfg.baseUrl}/oauth/authorize`);
	url.searchParams.set('response_type', 'code');
	url.searchParams.set('client_id', cfg.clientId);
	url.searchParams.set('redirect_uri', params.redirectUri);
	url.searchParams.set('scope', 'public');
	url.searchParams.set('state', params.state);
	url.searchParams.set('code_challenge', challengeS256(params.verifier));
	url.searchParams.set('code_challenge_method', 'S256');
	return url.toString();
}

/** Network failure, timeout, 5xx or an unusable answer from WCA. */
export class WcaUnreachableError extends Error {
	constructor(detail: string) {
		super(`WCA unreachable: ${detail}`);
		this.name = 'WcaUnreachableError';
	}
}

export interface WcaMe {
	id: number;
	wcaId: string | null;
	name: string;
	countryIso2: string | null;
}

const tokenSchema = z.object({ access_token: z.string().min(1) });

const meSchema = z.object({
	me: z.object({
		id: z.number().int().positive(),
		wca_id: z.string().regex(WCA_ID_RE).nullable().optional(),
		name: z.string().max(200).optional().default(''),
		country_iso2: z.string().max(4).nullable().optional()
	})
});

type FetchImpl = typeof fetch;

async function call(fetchImpl: FetchImpl, url: string, init: RequestInit): Promise<unknown> {
	let res: Response;
	try {
		res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(WCA_TIMEOUT_MS) });
	} catch (err) {
		throw new WcaUnreachableError((err as Error)?.name ?? 'network');
	}
	if (!res.ok) throw new WcaUnreachableError(`HTTP ${res.status}`);
	try {
		return await res.json();
	} catch {
		throw new WcaUnreachableError('invalid JSON');
	}
}

/** Code -> token -> /api/v0/me. The token never leaves this function. */
export async function fetchWcaMe(
	cfg: WcaConfig,
	input: { code: string; verifier: string; redirectUri: string },
	fetchImpl: FetchImpl = fetch
): Promise<WcaMe> {
	const tokenBody = await call(fetchImpl, `${cfg.baseUrl}/oauth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code: input.code,
			redirect_uri: input.redirectUri,
			client_id: cfg.clientId,
			client_secret: cfg.clientSecret,
			code_verifier: input.verifier
		})
	});
	const token = tokenSchema.safeParse(tokenBody);
	if (!token.success) throw new WcaUnreachableError('no access token');

	const meBody = await call(fetchImpl, `${cfg.baseUrl}/api/v0/me`, {
		headers: { authorization: `Bearer ${token.data.access_token}`, accept: 'application/json' }
	});
	const me = meSchema.safeParse(meBody);
	if (!me.success) throw new WcaUnreachableError('unexpected /me response');
	return {
		id: me.data.me.id,
		wcaId: me.data.me.wca_id ?? null,
		name: me.data.me.name,
		countryIso2: me.data.me.country_iso2 ?? null
	};
}
