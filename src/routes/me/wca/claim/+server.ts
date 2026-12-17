import { redirect } from '@sveltejs/kit';
import { rateLimit } from '#lib/server/http.ts';
import { wcaMember } from '#lib/server/wca/member.ts';
import {
	authorizeUrl,
	cookieOptions,
	createVerifier,
	OAUTH_COOKIE,
	OAUTH_TTL_S,
	randomToken,
	redirectUri,
	signValue,
	wcaConfig
} from '#lib/server/wca/oauth.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, cookies, url }) => {
	const { user } = await wcaMember(locals);
	const cfg = wcaConfig();
	if (!cfg) redirect(303, '/me/wca?result=not_configured');
	if (!rateLimit(`wca-claim:${user.id}`, 10, 10 * 60 * 1000).ok) {
		redirect(303, '/me/wca?result=too_many');
	}

	const state = randomToken(24);
	const verifier = createVerifier();
	cookies.set(
		OAUTH_COOKIE,
		signValue(OAUTH_COOKIE, { state, verifier, userId: user.id }, OAUTH_TTL_S),
		cookieOptions(OAUTH_TTL_S)
	);
	redirect(302, authorizeUrl(cfg, { state, verifier, redirectUri: redirectUri(url.origin) }), {
		external: [new URL(cfg.baseUrl).origin]
	});
};
