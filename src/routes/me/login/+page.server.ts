import { redirect } from '@sveltejs/kit';
import { audit, clientIp } from '#lib/server/audit.ts';
import { getFeatures } from '#lib/server/features.ts';
import { member } from '#lib/server/accounts/member.ts';
import { clearNotice, linkedAccounts } from '#lib/server/accounts/settings.ts';
import { clearAuthCookies, freshUntil, isFresh, revokeAllSessions } from '#lib/server/session.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { db, user, session, profile } = await member(locals);
	return {
		profile: { notice: profile.notice },
		accounts: await linkedAccounts(db, user.id),
		providers: getFeatures().providers,
		fresh: isFresh(session),
		freshUntil: freshUntil(session)
	};
};

const ip = (e: RequestEvent) => clientIp(e.request, e.getClientAddress);

export const actions: Actions = {
	dismissNotice: async (event) => {
		const { db, user } = await member(event.locals);
		await clearNotice(db, user.id);
		return { action: 'dismissNotice' };
	},

	revokeAll: async (event) => {
		const { db, user } = await member(event.locals);
		const count = await revokeAllSessions(db, user.id);
		await audit(db, {
			actorId: user.id,
			action: 'session.revoke_all',
			target: `sessions:${count}`,
			ip: ip(event)
		});
		await clearAuthCookies(event.cookies);
		redirect(303, '/login?notice=signed_out_everywhere');
	}
};
