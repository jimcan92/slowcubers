import { fail } from '@sveltejs/kit';
import { member } from '#lib/server/accounts/member.ts';
import { fieldErrors, formToObject } from '#lib/server/accounts/onboarding.ts';
import { themeFormSchema, updateTheme } from '#lib/server/accounts/settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { profile } = await member(locals);
	return { profile: { theme: profile.theme } };
};

export const actions: Actions = {
	theme: async (event) => {
		const { db, user } = await member(event.locals);
		const parsed = themeFormSchema.safeParse(formToObject(await event.request.formData()));
		if (!parsed.success) return fail(400, { action: 'theme', errors: fieldErrors(parsed.error) });
		await updateTheme(db, user.id, parsed.data.theme);
		return { action: 'theme', saved: true, theme: parsed.data.theme };
	}
};
