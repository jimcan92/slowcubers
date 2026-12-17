import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { eq } from 'drizzle-orm';
import { building } from '$app/env';
import { getAuth } from '#lib/server/auth.ts';
import { getDb, schema } from '#lib/server/db/index.ts';
import { needsOnboardingRedirect, withHeaders } from '#lib/server/security.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.session = null;
	event.locals.profile = null;

	const auth = building ? null : await getAuth();
	const path = event.url.pathname;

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
			if (!event.locals.profile && needsOnboardingRedirect(path)) {
				return withHeaders(new Response(null, { status: 303, headers: { location: '/welcome' } }));
			}
		}
	}

	const response = auth
		? await svelteKitHandler({ auth, event, resolve, building })
		: await resolve(event);
	return withHeaders(response);
};
