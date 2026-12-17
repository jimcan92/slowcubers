import { error, json } from '@sveltejs/kit';
import { parseJson } from '#lib/server/http.ts';
import { testAuthEnabled, testLogin, testLoginBody } from '#lib/server/test-auth.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
	if (!testAuthEnabled()) error(404, 'Not found');
	const parsed = await parseJson(request, testLoginBody);
	if (!parsed.ok) return parsed.response;
	const { userId, cookie } = await testLogin(parsed.data);
	cookies.set(cookie.name, cookie.value, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: cookie.secure,
		maxAge: cookie.maxAge
	});
	return json({ ok: true, userId });
};
