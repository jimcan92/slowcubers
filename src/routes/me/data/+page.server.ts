import { fail, redirect } from '@sveltejs/kit';
import { clientIp } from '#lib/server/audit.ts';
import { getDb } from '#lib/server/db/index.ts';
import { softDeleteAccount } from '#lib/server/accounts/deletion.ts';
import { linkedAccounts } from '#lib/server/accounts/settings.ts';
import { clearAuthCookies, freshUntil, isFresh } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

async function member(locals: App.Locals) {
	const db = await getDb();
	if (!db || !locals.user || !locals.session) redirect(303, '/login');
	if (!locals.profile) redirect(303, '/welcome');
	return { db, user: locals.user, session: locals.session, profile: locals.profile };
}

export const load: PageServerLoad = async ({ locals }) => {
	const { db, user, session, profile } = await member(locals);
	const accounts = await linkedAccounts(db, user.id);
	return {
		handle: profile.handle,
		fresh: isFresh(session),
		freshUntil: freshUntil(session),
		providers: accounts.map((a) => a.providerId)
	};
};

export const actions: Actions = {
	delete: async ({ request, locals, cookies, getClientAddress }) => {
		const { db, user, session, profile } = await member(locals);
		if (!isFresh(session)) {
			return fail(403, { error: 'Log in again to delete your account.', stale: true });
		}
		const form = await request.formData();
		const typed = String(form.get('confirmHandle') ?? '')
			.trim()
			.replace(/^@/, '')
			.toLowerCase();
		if (typed !== profile.handle) {
			return fail(400, {
				error: `Type your handle (${profile.handle}) to confirm.`,
				stale: false
			});
		}
		await softDeleteAccount(db, user.id, { ip: clientIp(request, getClientAddress) });
		await clearAuthCookies(cookies);
		redirect(303, '/?notice=deleted');
	}
};
