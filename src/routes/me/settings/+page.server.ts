import { fail, redirect } from '@sveltejs/kit';
import { countryOptions } from '#lib/geo/countries.ts';
import { audit, clientIp } from '#lib/server/audit.ts';
import { getDb } from '#lib/server/db/index.ts';
import { getFeatures } from '#lib/server/features.ts';
import { pickerState } from '#lib/server/places.ts';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import {
	clearNotice,
	linkedAccounts,
	privacyFormSchema,
	profileFormSchema,
	themeFormSchema,
	updatePrivacy,
	updateProfile,
	updateTheme
} from '#lib/server/accounts/settings.ts';
import { clearAuthCookies, freshUntil, isFresh, revokeAllSessions } from '#lib/server/session.ts';
import { activeLinkFor } from '#lib/server/wca/links.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

async function member(locals: App.Locals) {
	const db = await getDb();
	if (!db || !locals.user || !locals.session) redirect(303, '/login');
	if (!locals.profile) redirect(303, '/welcome');
	return { db, user: locals.user, session: locals.session, profile: locals.profile };
}

export const load: PageServerLoad = async ({ locals }) => {
	const { db, user, session, profile } = await member(locals);
	// Together: the database is remote, so each wait in a row delays the page.
	const [place, wcaLink, accounts] = await Promise.all([
		pickerState(db, profile.psgcCode),
		activeLinkFor(db, user.id),
		linkedAccounts(db, user.id)
	]);
	return {
		profile: {
			handle: profile.handle,
			displayName: profile.displayName,
			countryCode: profile.countryCode,
			theme: profile.theme,
			showSchool: profile.showSchool,
			hideWcaId: profile.hideWcaId,
			minor: profile.ageBracket === '13_17',
			notice: profile.notice
		},
		place,
		countries: countryOptions(),
		admin: profile.role === 'admin',
		wcaId: wcaLink?.wcaId ?? null,
		accounts,
		providers: getFeatures().providers,
		fresh: isFresh(session),
		freshUntil: freshUntil(session)
	};
};

const ip = (e: RequestEvent) => clientIp(e.request, e.getClientAddress);

export const actions: Actions = {
	profile: async (event) => {
		const { db, user } = await member(event.locals);
		const values = formToObject(await event.request.formData());
		const parsed = profileFormSchema.safeParse(values);
		if (!parsed.success) {
			return fail(400, { action: 'profile', values, errors: fieldErrors(parsed.error) });
		}
		const result = await updateProfile(db, user.id, parsed.data);
		if (!result.ok) return fail(400, { action: 'profile', values, errors: result.errors });
		return { action: 'profile', saved: true };
	},

	privacy: async (event) => {
		const { db, user, profile } = await member(event.locals);
		const parsed = privacyFormSchema.safeParse(formToObject(await event.request.formData()));
		if (!parsed.success) {
			return fail(400, { action: 'privacy', errors: fieldErrors(parsed.error) });
		}
		const result = await updatePrivacy(db, user.id, profile.ageBracket === '13_17', parsed.data);
		if (!result.ok) return fail(400, { action: 'privacy', errors: result.errors });
		return { action: 'privacy', saved: true };
	},

	theme: async (event) => {
		const { db, user } = await member(event.locals);
		const parsed = themeFormSchema.safeParse(formToObject(await event.request.formData()));
		if (!parsed.success) return fail(400, { action: 'theme', errors: fieldErrors(parsed.error) });
		await updateTheme(db, user.id, parsed.data.theme);
		return { action: 'theme', saved: true, theme: parsed.data.theme };
	},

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
