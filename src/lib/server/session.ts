import { json } from '@sveltejs/kit';
import type { Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { FRESH_AGE, getAuth } from './auth.ts';
import { getDb, schema, type Db } from './db/index.ts';
import type { Profile } from './db/schema.ts';

/** True when the session was created (a real login) less than FRESH_AGE seconds ago. */
export function isFresh(session: { createdAt: Date | string } | null, now = Date.now()): boolean {
	if (!session) return false;
	return now - new Date(session.createdAt).getTime() < FRESH_AGE * 1000;
}

/** Epoch ms when the session stops counting as fresh. */
export function freshUntil(session: { createdAt: Date | string }): number {
	return new Date(session.createdAt).getTime() + FRESH_AGE * 1000;
}

export const MEMBER_STATUSES: readonly Profile['status'][] = ['active', 'limited'];

export type MemberResult =
	{ ok: true; db: Db; userId: string; profile: Profile } | { ok: false; response: Response };

/** For JSON APIs: a logged-in, onboarded, not deleted/banned member. */
export async function requireMember(locals: App.Locals): Promise<MemberResult> {
	const db = await getDb();
	if (!db) return { ok: false, response: json({ error: 'accounts_disabled' }, { status: 503 }) };
	if (!locals.user)
		return { ok: false, response: json({ error: 'unauthorized' }, { status: 401 }) };
	const profile = locals.profile;
	if (!profile) return { ok: false, response: json({ error: 'onboarding' }, { status: 403 }) };
	if (!MEMBER_STATUSES.includes(profile.status)) {
		return { ok: false, response: json({ error: 'forbidden' }, { status: 403 }) };
	}
	return { ok: true, db, userId: locals.user.id, profile };
}

export async function revokeAllSessions(db: Db, userId: string): Promise<number> {
	const rows = await db
		.delete(schema.session)
		.where(eq(schema.session.userId, userId))
		.returning({ id: schema.session.id });
	return rows.length;
}

/** Removes Better Auth's cookies from the browser. */
export async function clearAuthCookies(cookies: Pick<Cookies, 'delete'>): Promise<void> {
	const auth = await getAuth();
	if (!auth) return;
	const ctx = await auth.$context;
	for (const c of [
		ctx.authCookies.sessionToken,
		ctx.authCookies.sessionData,
		ctx.authCookies.dontRememberToken,
		ctx.authCookies.accountData
	]) {
		if (c) cookies.delete(c.name, { path: '/' });
	}
}
