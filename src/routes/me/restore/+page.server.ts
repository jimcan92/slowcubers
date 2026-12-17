import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { clientIp } from '#lib/server/audit.ts';
import { getDb, schema } from '#lib/server/db/index.ts';
import { restoreAccount } from '#lib/server/accounts/deletion.ts';
import { clearAuthCookies } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const profile = locals.profile;
	if (!profile || profile.status !== 'deleted') redirect(303, '/');
	return {
		handle: profile.handle,
		purgeAfter: profile.purgeAfter?.getTime() ?? null,
		canRestore: !!profile.purgeAfter && profile.purgeAfter.getTime() > Date.now()
	};
};

export const actions: Actions = {
	restore: async ({ locals, request, getClientAddress }) => {
		const db = await getDb();
		if (!db || !locals.user) redirect(303, '/login');
		const result = await restoreAccount(db, locals.user.id, {
			ip: clientIp(request, getClientAddress)
		});
		if (result === 'expired')
			return fail(410, { error: 'This account can no longer be restored.' });
		redirect(303, '/me/settings');
	},
	keep: async ({ locals, cookies }) => {
		const db = await getDb();
		if (db && locals.session) {
			await db.delete(schema.session).where(eq(schema.session.id, locals.session.id));
		}
		await clearAuthCookies(cookies);
		redirect(303, '/?notice=deleted');
	}
};
