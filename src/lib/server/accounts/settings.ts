import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { isCountryCode } from '#lib/geo/countries.ts';
import { PRIVACY_VERSION } from '#lib/legal/versions.ts';
import { THEMES, SYSTEM } from '#lib/states/theme.svelte.ts';
import { schema, type Db } from '../db/index.ts';
import { PSGC_RE } from '../places.ts';
import { displayNameSchema } from './handle.ts';
import { resolvePlace, type FieldErrors } from './onboarding.ts';

const optionalCode = z
	.string()
	.trim()
	.optional()
	.transform((s) => (s ? s : undefined))
	.pipe(z.string().regex(PSGC_RE, 'Pick a place from the list.').optional());

export const profileFormSchema = z
	.object({
		displayName: displayNameSchema,
		country: z.string().trim().toUpperCase().refine(isCountryCode, 'Pick a country.'),
		region: optionalCode,
		province: optionalCode,
		city: optionalCode
	})
	.superRefine((v, ctx) => {
		if (v.country === 'PH' && !v.region) {
			ctx.addIssue({ code: 'custom', path: ['region'], message: 'Pick your region.' });
		}
	});

const THEME_IDS = new Set<string>([SYSTEM, ...THEMES.map((t) => t.id)]);
export const themeFormSchema = z.object({
	theme: z.string().refine((t) => THEME_IDS.has(t), 'Pick a theme from the list.')
});

const checkbox = z
	.literal('on')
	.optional()
	.transform((v) => v === 'on');

export const privacyFormSchema = z.object({
	showSchool: checkbox,
	hideWcaId: checkbox,
	guardian: checkbox
});

export async function updateProfile(
	db: Db,
	userId: string,
	input: z.infer<typeof profileFormSchema>
): Promise<{ ok: true } | { ok: false; errors: FieldErrors }> {
	const place = await resolvePlace(db, input);
	if (!place.ok) return { ok: false, errors: place.errors };
	await db
		.update(schema.profiles)
		.set({ displayName: input.displayName, countryCode: input.country, psgcCode: place.code })
		.where(eq(schema.profiles.userId, userId));
	return { ok: true };
}

/**
 * Minors can show their school only with the "my parent or guardian knows" box, which is
 * recorded as a `school_guardian` consent.
 */
export async function updatePrivacy(
	db: Db,
	userId: string,
	minor: boolean,
	input: z.infer<typeof privacyFormSchema>
): Promise<{ ok: true } | { ok: false; errors: FieldErrors }> {
	if (minor && input.showSchool && !input.guardian) {
		return {
			ok: false,
			errors: { guardian: 'Tick this box to show your school: your parent or guardian must know.' }
		};
	}
	await db.transaction(async (tx) => {
		await tx
			.update(schema.profiles)
			.set({ showSchool: input.showSchool, hideWcaId: input.hideWcaId })
			.where(eq(schema.profiles.userId, userId));
		if (minor && input.showSchool) {
			await tx
				.insert(schema.consents)
				.values({ userId, kind: 'school_guardian', version: PRIVACY_VERSION })
				.onConflictDoNothing();
		}
	});
	return { ok: true };
}

export async function updateTheme(db: Db, userId: string, theme: string): Promise<void> {
	await db.update(schema.profiles).set({ theme }).where(eq(schema.profiles.userId, userId));
}

export async function clearNotice(db: Db, userId: string): Promise<void> {
	await db.update(schema.profiles).set({ notice: null }).where(eq(schema.profiles.userId, userId));
}

export async function linkedAccounts(db: Db, userId: string) {
	return db
		.select({
			id: schema.account.id,
			providerId: schema.account.providerId,
			createdAt: schema.account.createdAt
		})
		.from(schema.account)
		.where(eq(schema.account.userId, userId));
}
