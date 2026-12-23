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

/** Paths a member whose account is pending deletion may still open. */
const DELETED_ALLOWED = [
	/^\/me\/restore(\/|$)/,
	/^\/privacy(\/|$)/,
	/^\/terms(\/|$)/,
	/^\/store-rules(\/|$)/,
	/^\/data-deletion(\/|$)/,
	/^\/api\//,
	/^\/_app\//
];

/** Pages a deleted-pending account is sent away from (APIs answer 403 on their own). */
export function needsRestoreRedirect(pathname: string): boolean {
	if (DELETED_ALLOWED.some((re) => re.test(pathname))) return false;
	if (/\.[a-z0-9]+$/i.test(pathname.split('/').pop() ?? '')) return false;
	return true;
}

/**
 * Friends pages hold what other members share with this one only, and /admin is for the owner: no
 * cache may keep them. By route, as the path can be written in other ways (`/%66riends`).
 */
export function isPrivateRoute(routeId: string | null): boolean {
	return !!routeId && /^\/(friends|leaderboards\/friends|api\/friends|admin)(\/|$)/.test(routeId);
}

/** Endpoints called server-to-server by third parties (no Origin header). */
const CSRF_EXEMPT = new Set(['/api/facebook/data-deletion']);

/**
 * SvelteKit's own CSRF rule, applied in hooks so `/api/facebook/data-deletion` can be exempt
 * once `kit.csrf.trustedOrigins` is `['*']` (Meta posts a form with no Origin header).
 */
export function isCrossSiteForm(request: Request, url: URL): boolean {
	if (CSRF_EXEMPT.has(url.pathname)) return false;
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
	const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	const formLike =
		!type ||
		type === 'application/x-www-form-urlencoded' ||
		type === 'multipart/form-data' ||
		type === 'text/plain' ||
		type === 'text/ping';
	return formLike && request.headers.get('origin') !== url.origin;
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
