import { redirect } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';

/** Who the account pages are for: a login with a profile. Others go to the page that makes one. */
export async function member(locals: App.Locals) {
	const db = await getDb();
	if (!db || !locals.user || !locals.session) redirect(303, '/login');
	if (!locals.profile) redirect(303, '/welcome');
	return { db, user: locals.user, session: locals.session, profile: locals.profile };
}
