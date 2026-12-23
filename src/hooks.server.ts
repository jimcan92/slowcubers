import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { eq } from 'drizzle-orm';
import { building } from '$app/env';
import { withNext } from '#lib/next.ts';
import { getAuth } from '#lib/server/auth.ts';
import { getDb, schema } from '#lib/server/db/index.ts';
import { isFresh } from '#lib/server/session.ts';
import {
	isCrossSiteForm,
	isPrivateRoute,
	needsOnboardingRedirect,
	needsRestoreRedirect,
	withHeaders
} from '#lib/server/security.ts';

const redirectTo = (location: string) =>
	withHeaders(new Response(null, { status: 303, headers: { location } }));

const jsonError = (status: number, code: string, message: string) =>
	withHeaders(
		new Response(JSON.stringify({ code, message }), {
			status,
			headers: { 'content-type': 'application/json' }
		})
	);

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.session = null;
	event.locals.profile = null;

	const path = event.url.pathname;
	if (!building && isCrossSiteForm(event.request, event.url)) {
		return withHeaders(
			new Response(`Cross-site ${event.request.method} form submissions are forbidden`, {
				status: 403
			})
		);
	}

	const auth = building ? null : await getAuth();

	if (auth && path === '/api/auth/unlink-account') {
		// Better Auth also checks this; answering here gives the page a clear reason.
		const result = await auth.api.getSession({ headers: event.request.headers });
		if (!result) return jsonError(401, 'UNAUTHORIZED', 'Log in first.');
		if (!isFresh(result.session)) {
			return jsonError(403, 'SESSION_NOT_FRESH', 'Log in again to unlink an account.');
		}
	}

	if (auth && !path.startsWith('/api/auth/')) {
		const result = await auth.api.getSession({ headers: event.request.headers });
		if (result) {
			event.locals.user = result.user;
			event.locals.session = result.session;
			const db = await getDb();
			if (db) {
				const [profile] = await db
					.select()
					.from(schema.profiles)
					.where(eq(schema.profiles.userId, result.user.id))
					.limit(1);
				event.locals.profile = profile ?? null;
			}
			const profile = event.locals.profile;
			if (!profile && needsOnboardingRedirect(path)) return redirectTo(withNext('/welcome', path));
			if (profile?.status === 'deleted' && needsRestoreRedirect(path)) {
				return redirectTo('/me/restore');
			}
		}
	}

	// src/app.html needs an absolute URL for the link preview image.
	const render: typeof resolve = (e, opts) =>
		resolve(e, {
			...opts,
			transformPageChunk: ({ html }) => html.replaceAll('__ORIGIN__', event.url.origin)
		});
	const response = auth
		? await svelteKitHandler({ auth, event, resolve: render, building })
		: await render(event);
	const answer = withHeaders(response);
	if (isPrivateRoute(event.route.id)) answer.headers.set('cache-control', 'private, no-store');
	return answer;
};
