import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { handle } from '../../src/hooks.server.ts';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { getAuth } from '../../src/lib/server/auth.ts';
import { softDeleteAccount } from '../../src/lib/server/accounts/deletion.ts';
import { freshDb, login, restoreEnv } from './helpers.ts';

let db: Db;

beforeEach(async () => {
	db = await freshDb();
});

afterAll(restoreEnv);

async function visit(path: string, cookie: string, init: RequestInit = {}) {
	const url = new URL(`http://127.0.0.1${path}`);
	const request = new Request(url, { ...init, headers: { cookie, ...(init.headers ?? {}) } });
	const locals = {} as App.Locals;
	let resolved = false;
	const response = await handle({
		event: {
			request,
			url,
			locals,
			cookies: { get: () => undefined, set: () => {}, delete: () => {}, getAll: () => [] },
			route: { id: null },
			isSubRequest: false
		} as never,
		resolve: async () => {
			resolved = true;
			return new Response('ok');
		}
	});
	return { response, resolved, locals };
}

describe('hooks', () => {
	it('sends a member pending deletion to /me/restore, except legal pages', async () => {
		const me = await login({ email: 'h@test.invalid', handle: 'hooked' });
		await softDeleteAccount(db, me.userId);
		const again = await login({ email: 'h@test.invalid' });

		const page = await visit('/me/settings', again.cookieHeader);
		expect(page.response.status).toBe(303);
		expect(page.response.headers.get('location')).toBe('/me/restore');

		const legal = await visit('/privacy', again.cookieHeader);
		expect(legal.resolved).toBe(true);
		expect(legal.locals.profile?.status).toBe('deleted');

		const restore = await visit('/me/restore', again.cookieHeader);
		expect(restore.resolved).toBe(true);
	});

	it('sends a login without a profile to /welcome', async () => {
		const me = await login({ email: 'n@test.invalid' });
		const res = await visit('/stats', me.cookieHeader);
		expect(res.response.headers.get('location')).toBe('/welcome');
		expect(res.response.headers.get('x-robots-tag')).toContain('noindex');
	});

	it('refuses unlink-account on a stale session', async () => {
		const me = await login({ email: 'u@test.invalid', handle: 'unlinker' });
		await db
			.update(schema.session)
			.set({ createdAt: new Date(Date.now() - 11 * 60 * 1000) })
			.where(eq(schema.session.userId, me.userId));
		const res = await visit('/api/auth/unlink-account', me.cookieHeader, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
			body: JSON.stringify({ accountId: 'x' })
		});
		expect(res.response.status).toBe(403);
		expect((await res.response.json()).code).toBe('SESSION_NOT_FRESH');
	});

	it('unlinking on a fresh session works, keeps the last login and is audited', async () => {
		const me = await login({ email: 'ul@test.invalid', handle: 'unlink_ok' });
		const ids = ['acc-google', 'acc-facebook'];
		for (const [i, providerId] of ['google', 'facebook'].entries()) {
			await db
				.insert(schema.account)
				.values({ id: ids[i], userId: me.userId, providerId, accountId: `${providerId}-1` });
		}
		const auth = (await getAuth())!;
		const headers = new Headers({ cookie: me.cookieHeader });
		await auth.api.unlinkAccount({ headers, body: { accountId: 'acc-facebook' } });
		const left = await db.select().from(schema.account).where(eq(schema.account.userId, me.userId));
		expect(left.map((a) => a.providerId)).toEqual(['google']);
		const audits = await db
			.select()
			.from(schema.auditLog)
			.where(eq(schema.auditLog.actorId, me.userId));
		expect(audits.map((a) => [a.action, a.target])).toContainEqual(['account.unlink', 'facebook']);

		await expect(
			auth.api.unlinkAccount({ headers, body: { accountId: 'acc-google' } })
		).rejects.toThrow();
		expect(await db.$count(schema.account, eq(schema.account.userId, me.userId))).toBe(1);
	});

	it('blocks cross-site form posts', async () => {
		const me = await login({ email: 'c@test.invalid', handle: 'csrf_user' });
		const res = await visit('/me/data?/delete', me.cookieHeader, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.test' },
			body: 'confirmHandle=csrf_user'
		});
		expect(res.response.status).toBe(403);
		expect(res.resolved).toBe(false);
	});
});
