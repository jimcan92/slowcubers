import { fail } from '@sveltejs/kit';
import { member } from '#lib/server/accounts/member.ts';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import { privacyFormSchema, updatePrivacy } from '#lib/server/accounts/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { profile } = await member(locals);
	return {
		profile: {
			showSchool: profile.showSchool,
			hideWcaId: profile.hideWcaId,
			minor: profile.ageBracket === '13_17'
		}
	};
};

export const actions: Actions = {
	privacy: async (event) => {
		const { db, user, profile } = await member(event.locals);
		const parsed = privacyFormSchema.safeParse(formToObject(await event.request.formData()));
		if (!parsed.success) {
			return fail(400, { action: 'privacy', errors: fieldErrors(parsed.error) });
		}
		const result = await updatePrivacy(db, user.id, profile.ageBracket === '13_17', parsed.data);
		if (!result.ok) return fail(400, { action: 'privacy', errors: result.errors });
		return { action: 'privacy', saved: true };
	}
};
