import { error, redirect } from '@sveltejs/kit';
import { getDb } from '../db/index.ts';
import { MEMBER_STATUSES } from '../session.ts';

/** For /me/wca pages and endpoints: a logged-in, onboarded, active member. */
export async function wcaMember(locals: App.Locals) {
	const db = await getDb();
	if (!db || !locals.user || !locals.session) redirect(303, '/login');
	if (!locals.profile) redirect(303, '/welcome');
	if (!MEMBER_STATUSES.includes(locals.profile.status)) error(403, 'Forbidden');
	return { db, user: locals.user, session: locals.session, profile: locals.profile };
}

export const CLAIM_RESULTS = [
	'claimed',
	'already_yours',
	'no_wca_id',
	'taken',
	'has_other',
	'unreachable',
	'expired',
	'not_configured',
	'too_many'
] as const;
export type ClaimResultCode = (typeof CLAIM_RESULTS)[number];

export function parseResultCode(value: string | null): ClaimResultCode | null {
	return (CLAIM_RESULTS as readonly string[]).includes(value ?? '')
		? (value as ClaimResultCode)
		: null;
}
