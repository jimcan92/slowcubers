import { redirect } from '@sveltejs/kit';
import { clientIp } from '#lib/server/audit.ts';
import { claimWcaId } from '#lib/server/wca/links.ts';
import { wcaMember, type ClaimResultCode } from '#lib/server/wca/member.ts';
import {
	COOKIE_PATH,
	cookieOptions,
	DISPUTE_COOKIE,
	DISPUTE_TTL_S,
	fetchWcaMe,
	OAUTH_COOKIE,
	oauthCookieSchema,
	redirectUri,
	signValue,
	verifyValue,
	wcaConfig,
	WcaUnreachableError
} from '#lib/server/wca/oauth.ts';
import type { RequestHandler } from './$types';

function back(result?: ClaimResultCode): never {
	redirect(303, result ? `/me/wca?result=${result}` : '/me/wca');
}

export const GET: RequestHandler = async ({ locals, cookies, url, request, getClientAddress }) => {
	const { db, user } = await wcaMember(locals);
	const saved = verifyValue(OAUTH_COOKIE, cookies.get(OAUTH_COOKIE), oauthCookieSchema);
	cookies.delete(OAUTH_COOKIE, { path: COOKIE_PATH });

	const err = url.searchParams.get('error');
	if (err === 'access_denied') back();
	if (err) back('unreachable');

	const cfg = wcaConfig();
	if (!cfg) back('not_configured');
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	if (!saved || saved.userId !== user.id || !state || state !== saved.state || !code) {
		back('expired');
	}
	if (code.length > 512) back('expired');

	let me: Awaited<ReturnType<typeof fetchWcaMe>>;
	try {
		me = await fetchWcaMe(cfg, {
			code,
			verifier: saved.verifier,
			redirectUri: redirectUri(url.origin)
		});
	} catch (e) {
		if (e instanceof WcaUnreachableError) back('unreachable');
		throw e;
	}

	const result = await claimWcaId(db, user.id, me, clientIp(request, getClientAddress));
	if (result.kind === 'taken') {
		cookies.set(
			DISPUTE_COOKIE,
			signValue(
				DISPUTE_COOKIE,
				{ userId: user.id, wcaId: result.wcaId, wcaUserId: result.wcaUserId },
				DISPUTE_TTL_S
			),
			cookieOptions(DISPUTE_TTL_S)
		);
	}
	back(result.kind);
};
