import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { DEFAULT_COUNTRY, isCountryCode } from '#lib/geo/countries.ts';
import { KIDS_NOTICE_VERSION, PRIVACY_VERSION } from '#lib/legal/versions.ts';
import { schema, type Db } from '../db/index.ts';
import { isUniqueViolation } from '../db/errors.ts';
import { getPlace, PSGC_RE } from '../places.ts';
import { displayNameSchema, handleSchema } from './handle.ts';

export const AGE_CHOICES = ['under_13', '13_17', '18_plus'] as const;

const optionalCode = z
	.string()
	.trim()
	.optional()
	.transform((s) => (s ? s : undefined))
	.pipe(z.string().regex(PSGC_RE, 'Pick a place from the list.').optional());

export const onboardingSchema = z
	.object({
		handle: handleSchema,
		displayName: displayNameSchema,
		ageBracket: z.enum(['13_17', '18_plus'], 'Pick your age bracket.'),
		country: z
			.string()
			.trim()
			.toUpperCase()
			.refine(isCountryCode, 'Pick a country.')
			.default(DEFAULT_COUNTRY),
		region: optionalCode,
		province: optionalCode,
		city: optionalCode,
		privacy: z.literal('on', 'Please accept the privacy notice to continue.'),
		kidsNotice: z.literal('on').optional()
	})
	.superRefine((v, ctx) => {
		if (v.ageBracket === '13_17' && v.kidsNotice !== 'on') {
			ctx.addIssue({
				code: 'custom',
				path: ['kidsNotice'],
				message: 'Please read and accept the notice for cubers aged 13 to 17.'
			});
		}
		if (v.country === 'PH' && !v.region) {
			ctx.addIssue({ code: 'custom', path: ['region'], message: 'Pick your region.' });
		}
	});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export type FieldErrors = Record<string, string>;

export function formToObject(form: FormData): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of form) if (typeof v === 'string') out[k] = v;
	return out;
}

export function fieldErrors(error: z.ZodError): FieldErrors {
	const out: FieldErrors = {};
	for (const issue of error.issues) {
		const key = String(issue.path[0] ?? '_');
		out[key] ??= issue.message;
	}
	return out;
}

/** Checks the chosen places form one chain and returns the most specific code. */
export async function resolvePlace(
	db: Db,
	input: Pick<OnboardingInput, 'country' | 'region' | 'province' | 'city'>
): Promise<{ ok: true; code: string | null } | { ok: false; errors: FieldErrors }> {
	if (input.country !== 'PH') return { ok: true, code: null };
	const chosen = [input.region, input.province, input.city];
	let parent: string | null = null;
	let code: string | null = null;
	for (const [i, value] of chosen.entries()) {
		if (!value) continue;
		const place = await getPlace(db, value);
		const field = ['region', 'province', 'city'][i];
		if (!place) return { ok: false, errors: { [field]: 'Pick a place from the list.' } };
		if (i === 0 && place.level !== 'region') {
			return { ok: false, errors: { region: 'Pick a region from the list.' } };
		}
		if (i > 0 && place.parent !== parent) {
			return { ok: false, errors: { [field]: 'That place is not inside your choice above.' } };
		}
		if (i === 1 && place.level === 'city') {
			return { ok: false, errors: { province: 'Pick a province from the list.' } };
		}
		if (i === 2 && place.level !== 'city') {
			return { ok: false, errors: { city: 'Pick a city or municipality from the list.' } };
		}
		parent = place.code;
		code = place.code;
	}
	// NCR cities sit directly under the region, so their province field stays empty.
	return { ok: true, code };
}

export type OnboardingResult = { ok: true } | { ok: false; errors: FieldErrors; status: 400 | 409 };

export async function completeOnboarding(
	db: Db,
	userId: string,
	input: OnboardingInput
): Promise<OnboardingResult> {
	const place = await resolvePlace(db, input);
	if (!place.ok) return { ok: false, errors: place.errors, status: 400 };

	const [taken] = await db
		.select({ userId: schema.profiles.userId })
		.from(schema.profiles)
		.where(eq(schema.profiles.handle, input.handle));
	if (taken && taken.userId !== userId) {
		return { ok: false, errors: { handle: 'That handle is taken.' }, status: 409 };
	}

	try {
		await db.transaction(async (tx) => {
			await tx.insert(schema.profiles).values({
				userId,
				handle: input.handle,
				displayName: input.displayName,
				ageBracket: input.ageBracket,
				countryCode: input.country,
				psgcCode: place.code
			});
			const consents: (typeof schema.consents.$inferInsert)[] = [
				{ userId, kind: 'privacy', version: PRIVACY_VERSION }
			];
			if (input.ageBracket === '13_17') {
				consents.push({ userId, kind: 'kids_notice', version: KIDS_NOTICE_VERSION });
			}
			await tx.insert(schema.consents).values(consents).onConflictDoNothing();
		});
	} catch (err) {
		if (isUniqueViolation(err)) {
			return { ok: false, errors: { handle: 'That handle is taken.' }, status: 409 };
		}
		throw err;
	}
	return { ok: true };
}

/** Under-13 sign-ups: remove the user, accounts, sessions and anything else, keeping nothing. */
export async function deleteUserNow(db: Db, userId: string): Promise<void> {
	await db.delete(schema.user).where(eq(schema.user.id, userId));
}
