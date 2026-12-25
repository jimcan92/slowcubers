import { fail } from '@sveltejs/kit';
import { countryOptions } from '#lib/geo/countries.ts';
import { member } from '#lib/server/accounts/member.ts';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import { profileFormSchema, updateProfile } from '#lib/server/accounts/settings.ts';
import { pickerState } from '#lib/server/places.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { db, profile } = await member(locals);
	return {
		profile: {
			handle: profile.handle,
			displayName: profile.displayName,
			countryCode: profile.countryCode
		},
		place: await pickerState(db, profile.psgcCode),
		countries: countryOptions()
	};
};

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
	}
};
