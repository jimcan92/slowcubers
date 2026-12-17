import { env } from './env.ts';

/** Paths a signed-in user without a profile may still open. */
const ONBOARDING_EXEMPT = [
	/^\/welcome(\/|$)/,
	/^\/login(\/|$)/,
	/^\/privacy(\/|$)/,
	/^\/terms(\/|$)/,
	/^\/store-rules(\/|$)/,
	/^\/data-deletion(\/|$)/,
	/^\/api\//,
	/^\/_app\//
];

export function needsOnboardingRedirect(pathname: string): boolean {
	if (ONBOARDING_EXEMPT.some((re) => re.test(pathname))) return false;
	// Static files (favicon.ico, robots.txt, images…).
	if (/\.[a-z0-9]+$/i.test(pathname.split('/').pop() ?? '')) return false;
	return true;
}

export function securityHeaders(): Record<string, string> {
	const headers: Record<string, string> = {
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
		'Cross-Origin-Opener-Policy': 'same-origin'
	};
	// Search engines stay blocked until the public launch gate.
	if (env.ALLOW_INDEXING !== '1') headers['X-Robots-Tag'] = 'noindex, nofollow';
	if (env.ORIGIN?.startsWith('https://')) {
		headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
	}
	return headers;
}

export function withHeaders(response: Response): Response {
	const headers = securityHeaders();
	try {
		for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
		return response;
	} catch {
		// Immutable headers (e.g. a fetched Response): copy it.
		const copy = new Response(response.body, response);
		for (const [k, v] of Object.entries(headers)) copy.headers.set(k, v);
		return copy;
	}
}
