import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { clientIp } from '#lib/server/audit.ts';
import { getDb } from '#lib/server/db/index.ts';
import { env } from '#lib/server/env.ts';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { handleFacebookDeletion, parseSignedRequest } from '#lib/server/accounts/facebook.ts';
import type { RequestHandler } from './$types';

const body = z.object({ signed_request: z.string().min(10).max(8192) });

/** Meta's data deletion callback (form-encoded `signed_request`). */
export const POST: RequestHandler = async ({ request, url, getClientAddress }) => {
	const ip = clientIp(request, getClientAddress);
	const limit = rateLimit(`fb-delete:${ip ?? 'anon'}`, 30, 60_000);
	if (!limit.ok) return tooManyRequests(limit);

	const secret = env.FACEBOOK_CLIENT_SECRET;
	const db = await getDb();
	if (!secret || !db) return json({ error: 'not_configured' }, { status: 503 });

	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return json({ error: 'invalid_body' }, { status: 400 });
	}
	const parsed = body.safeParse({ signed_request: form.get('signed_request') });
	if (!parsed.success) return json({ error: 'invalid_body' }, { status: 400 });

	const verified = parseSignedRequest(parsed.data.signed_request, secret);
	if (!verified.ok) return json({ error: verified.reason }, { status: 400 });

	const { code } = await handleFacebookDeletion(db, verified.payload.user_id, { ip });
	const origin = env.ORIGIN || url.origin;
	return json({
		url: `${origin}/data-deletion?code=${encodeURIComponent(code)}`,
		confirmation_code: code
	});
};
