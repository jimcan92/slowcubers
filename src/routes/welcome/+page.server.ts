import { fail, redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/next.ts';
import { countryOptions, DEFAULT_COUNTRY } from '#lib/geo/countries.ts';
import { getDb } from '#lib/server/db/index.ts';
import { listChildren, listRegions } from '#lib/server/places.ts';
import {
	completeOnboarding,
	deleteUserNow,
	fieldErrors,
	formToObject,
	onboardingSchema
} from '#lib/server/accounts/onboarding.ts';
import { clearAuthCookies } from '#lib/server/session.ts';
import type { Actions, PageServerLoad } from './$types';

/** Where the visitor was going when the onboarding came first. */
const nextFrom = (url: URL) => safeNext(url.searchParams.get('next')) ?? '/';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.profile) redirect(303, nextFrom(url));
	const db = await getDb();
	return {
		loggedIn: !!locals.user,
		suggestedName: locals.user?.name?.slice(0, 40) ?? '',
		countries: countryOptions(),
		defaultCountry: DEFAULT_COUNTRY,
		regions: db && locals.user ? await listRegions(db) : []
	};
};

export const actions: Actions = {
	default: async ({ request, locals, cookies, url }) => {
		const db = await getDb();
		if (!db || !locals.user) redirect(303, '/login');
		if (locals.profile) redirect(303, nextFrom(url));
		const values = formToObject(await request.formData());

		if (values.ageBracket === 'under_13') {
			// Nothing is kept for under-13s: not the profile, not the login.
			await deleteUserNow(db, locals.user.id);
			await clearAuthCookies(cookies);
			redirect(303, '/?notice=under13');
		}

		const parsed = onboardingSchema.safeParse(values);
		const keep = {
			handle: values.handle ?? '',
			displayName: values.displayName ?? '',
			ageBracket: values.ageBracket ?? '',
			country: values.country ?? DEFAULT_COUNTRY,
			region: values.region ?? '',
			province: values.province ?? '',
			city: values.city ?? ''
		};
		// Re-send the option lists the picker had open.
		const failWith = async (status: number, errors: Record<string, string>) =>
			fail(status, {
				values: keep,
				errors,
				level1: /^\d{9,10}$/.test(keep.region) ? await listChildren(db, keep.region) : [],
				level2: /^\d{9,10}$/.test(keep.province) ? await listChildren(db, keep.province) : []
			});
		if (!parsed.success) return failWith(400, fieldErrors(parsed.error));

		const result = await completeOnboarding(db, locals.user.id, parsed.data);
		if (!result.ok) return failWith(result.status, result.errors);
		redirect(303, nextFrom(url));
	}
};
