import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq, sql } from 'drizzle-orm';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { actions as dataActions } from '../../src/routes/me/data/+page.server.ts';
import { GET as exportGET } from '../../src/routes/me/data/export.json/+server.ts';
import { GET as csvGET } from '../../src/routes/me/data/solves.csv/+server.ts';
import { actions as restoreActions } from '../../src/routes/me/restore/+page.server.ts';
import { POST as fbPOST } from '../../src/routes/api/facebook/data-deletion/+server.ts';
import { load as statusLoad } from '../../src/routes/data-deletion/+page.server.ts';
import { load as profileLoad } from '../../src/routes/u/[handle]/+page.server.ts';
import { POST as syncPOST } from '../../src/routes/api/solves/sync/+server.ts';
import {
	AUDIT_RETENTION_DAYS,
	IP_RETENTION_DAYS,
	purge,
	restoreAccount,
	softDeleteAccount
} from '../../src/lib/server/accounts/deletion.ts';
import { signRequest } from '../../src/lib/server/accounts/facebook.ts';
import {
	FB_SECRET,
	countWhere,
	event,
	formRequest,
	freshDb,
	jsonRequest,
	localsFor,
	login,
	restoreEnv,
	run,
	solve,
	type Login
} from './helpers.ts';

let db: Db;

beforeEach(async () => {
	db = await freshDb();
});

afterAll(restoreEnv);

const DAY = 24 * 60 * 60 * 1000;

async function syncFor(who: Login, n = 3) {
	const e = event(
		jsonRequest('http://x/api/solves/sync', { solves: Array.from({ length: n }, () => solve()) }),
		who.locals
	) as never;
	const res = (await syncPOST(e)) as Response;
	expect(res.status).toBe(200);
}

async function addAccount(userId: string, providerId: string, accountId: string, token?: string) {
	await db.insert(schema.account).values({
		id: crypto.randomUUID(),
		userId,
		providerId,
		accountId,
		accessToken: token ?? null,
		refreshToken: token ? `${token}-refresh` : null,
		idToken: token ? `${token}-id` : null
	});
}

describe('export', () => {
	it('streams the member data as JSON without tokens, and solves as CSV', async () => {
		const me = await login({ email: 'ex@test.invalid', handle: 'exporter' });
		await addAccount(me.userId, 'google', 'g-123', 'super-secret-token');
		await db.insert(schema.consents).values({ userId: me.userId, kind: 'privacy', version: 'v1' });
		await syncFor(me, 4);
		const other = await login({ email: 'other@test.invalid', handle: 'other_ex' });
		await syncFor(other, 2);

		const res = (await exportGET(
			event(new Request('http://x/me/data/export.json'), me.locals) as never
		)) as Response;
		expect(res.status).toBe(200);
		expect(res.headers.get('content-disposition')).toContain('attachment');
		const text = await res.text();
		expect(text).not.toContain('super-secret-token');
		expect(text).not.toContain('g-123');
		expect(text).not.toMatch(/accessToken|refreshToken|idToken|ip_?hash/i);
		const data = JSON.parse(text);
		expect(data.user.email).toBe('ex@test.invalid');
		expect(data.profile.handle).toBe('exporter');
		expect(data.accounts.map((a: { provider: string }) => a.provider)).toContain('google');
		expect(data.consents).toHaveLength(1);
		expect(data.solves).toHaveLength(4);
		expect(data.personalBests.length).toBeGreaterThan(0);
		expect(data.dataRequests.map((r: { kind: string }) => r.kind)).toContain('export');

		const csv = (await csvGET(
			event(new Request('http://x/me/data/solves.csv'), me.locals) as never
		)) as Response;
		const lines = (await csv.text()).trim().split('\n');
		expect(lines[0]).toMatch(/^created_at,event,time_ms/);
		expect(lines).toHaveLength(5);
	});

	it('has the comments, safe for spreadsheets', async () => {
		const me = await login({ email: 'ex2@test.invalid', handle: 'exporter_two' });
		const solves = [
			solve({ comment: '=1+1, "nice"' }),
			solve({ comment: 'Two\nlines' }),
			solve({ comment: '' })
		];
		await syncPOST(event(jsonRequest('http://x/api/solves/sync', { solves }), me.locals) as never);
		const get = async (handler: typeof csvGET | typeof exportGET, file: string) => {
			const request = new Request(`http://x/me/data/${file}`);
			return ((await handler(event(request, me.locals) as never)) as Response).text();
		};
		const data = JSON.parse(await get(exportGET, 'export.json'));
		expect(data.solves.map((s: { comment: unknown }) => s.comment)).toEqual([
			'=1+1, "nice"',
			'Two\nlines',
			null
		]);
		const csv = await get(csvGET, 'solves.csv');
		expect(csv.split('\n')[0]).toMatch(/,client_id,comment$/);
		expect(csv).toContain(`,${solves[0].clientId},"'=1+1, ""nice"""\n`);
		expect(csv).toContain(`,${solves[1].clientId},"Two\nlines"\n`);
		expect(csv).toContain(`,${solves[2].clientId},\n`);
	});

	it('refuses anonymous downloads', async () => {
		const out = await run(exportGET, event(new Request('http://x/me/data/export.json')));
		expect(out).toEqual({ kind: 'error', status: 401 });
	});
});

describe('delete account', () => {
	const del = (who: Login, confirmHandle: string) => {
		const e = event(formRequest('http://x/me/data?/delete', { confirmHandle }), who.locals);
		return { e, out: run(dataActions.delete, e) };
	};

	it('needs a fresh session and the typed handle', async () => {
		const me = await login({ email: 'd1@test.invalid', handle: 'deleter_one' });
		expect((await del(me, 'wrong').out).kind).toBe('fail');

		const stale = {
			...me.locals,
			session: { ...me.locals.session!, createdAt: new Date(Date.now() - 11 * 60 * 1000) }
		};
		const out = await run(
			dataActions.delete,
			event(formRequest('http://x/me/data?/delete', { confirmHandle: 'deleter_one' }), stale)
		);
		expect(out).toMatchObject({ kind: 'fail', status: 403 });
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p.status).toBe('active');
	});

	it('hides everything, revokes sessions, unlinks WCA and logs it', async () => {
		const me = await login({ email: 'd2@test.invalid', handle: 'deleter_two' });
		const second = await login({ email: 'd2@test.invalid' });
		await db
			.insert(schema.wcaLinks)
			.values({ userId: me.userId, wcaId: '2019DELA01', wcaUserId: 1 });
		await db.insert(schema.listings).values({
			sellerId: me.userId,
			title: 'GAN 12',
			condition: 'good',
			pricePhp: 1500,
			messengerUrl: 'https://m.me/x',
			status: 'active'
		});

		const { e, out } = del(me, '@Deleter_Two');
		expect(await out).toEqual({ kind: 'redirect', status: 303, location: '/?notice=deleted' });
		expect(e.cookies.deleted.length).toBeGreaterThan(0);

		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p.status).toBe('deleted');
		expect(p.purgeAfter!.getTime() - p.deletedAt!.getTime()).toBe(7 * DAY);
		expect(await countWhere(db, 'session', 'user_id', me.userId)).toBe(0);
		expect((await localsFor(second.cookieHeader)).user).toBeNull();
		const [l] = await db
			.select()
			.from(schema.listings)
			.where(eq(schema.listings.sellerId, me.userId));
		expect(l.status).toBe('hidden');
		const [w] = await db
			.select()
			.from(schema.wcaLinks)
			.where(eq(schema.wcaLinks.userId, me.userId));
		expect(w.status).toBe('unlinked');
		expect(w.unlinkedAt).not.toBeNull();
		const [req] = await db
			.select()
			.from(schema.dataRequests)
			.where(eq(schema.dataRequests.userId, me.userId));
		expect(req).toMatchObject({ kind: 'delete', status: 'in_progress' });
		expect(await countWhere(db, 'audit_log', 'actor_id', me.userId)).toBe(1);

		const profile = await run(
			profileLoad,
			event(new Request('http://x/u/deleter_two'), undefined, { params: { handle: 'deleter_two' } })
		);
		expect(profile).toEqual({ kind: 'error', status: 404 });
	});
});

describe('restore', () => {
	it('restores within 7 days, not after', async () => {
		const me = await login({ email: 'rs@test.invalid', handle: 'restorer' });
		const t0 = new Date(Date.now() - 2 * DAY);
		await softDeleteAccount(db, me.userId, { now: t0 });

		// Logging in again: hooks send the member to /me/restore with this locals.profile.
		const again = await login({ email: 'rs@test.invalid' });
		expect(again.locals.profile?.status).toBe('deleted');
		const out = await run(
			restoreActions.restore,
			event(formRequest('http://x/me/restore?/restore', {}), again.locals)
		);
		expect(out).toEqual({ kind: 'redirect', status: 303, location: '/me/settings' });
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p).toMatchObject({ status: 'active', deletedAt: null, purgeAfter: null });
		const [req] = await db
			.select()
			.from(schema.dataRequests)
			.where(eq(schema.dataRequests.userId, me.userId));
		expect(req.status).toBe('done');

		await softDeleteAccount(db, me.userId, { now: new Date(Date.now() - 8 * DAY) });
		expect(await restoreAccount(db, me.userId)).toBe('expired');
	});

	it.each([
		['active', null, 'active'],
		['banned', null, 'banned'],
		['limited', null, 'limited'],
		['limited', 5, 'limited'],
		['limited', 1, 'active'],
		// Deleted before the status was kept.
		[null, null, 'active']
	] as const)('puts %s (until day %s) back as %s', async (status, days, after) => {
		const me = await login({ email: 'st@test.invalid', handle: 'status_quo' });
		const t0 = Date.now() - 2 * DAY;
		const limitedUntil = days === null ? null : new Date(t0 + days * DAY);
		const mine = eq(schema.profiles.userId, me.userId);
		await db
			.update(schema.profiles)
			.set({ status: status ?? 'active', limitedUntil })
			.where(mine);
		await softDeleteAccount(db, me.userId, { now: new Date(t0) });
		// Facebook can ask for the same again.
		await softDeleteAccount(db, me.userId, { now: new Date(t0), kind: 'fb_delete' });
		if (!status) await db.update(schema.profiles).set({ statusBeforeDeletion: null }).where(mine);
		expect(await restoreAccount(db, me.userId)).toBe('restored');
		const [p] = await db.select().from(schema.profiles).where(mine);
		expect(p).toMatchObject({
			status: after,
			limitedUntil: after === 'limited' ? limitedUntil : null,
			statusBeforeDeletion: null,
			deletedAt: null,
			purgeAfter: null
		});
	});

	it('"keep it deleted" logs out', async () => {
		const me = await login({ email: 'kd@test.invalid', handle: 'keeper' });
		await softDeleteAccount(db, me.userId);
		const again = await login({ email: 'kd@test.invalid' });
		const e = event(formRequest('http://x/me/restore?/keep', {}), again.locals);
		expect((await run(restoreActions.keep, e)).kind).toBe('redirect');
		expect(await countWhere(db, 'session', 'user_id', me.userId)).toBe(0);
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p.status).toBe('deleted');
	});
});

async function userFkColumns(): Promise<[string, string][]> {
	const res = await db.execute(sql`
		select kcu.table_name, kcu.column_name
		from information_schema.referential_constraints rc
		join information_schema.key_column_usage kcu on kcu.constraint_name = rc.constraint_name
		join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.unique_constraint_name
		where ccu.table_name = 'user' and ccu.column_name = 'id'`);
	const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as {
		table_name: string;
		column_name: string;
	}[];
	return rows.map((r) => [r.table_name, r.column_name]);
}

describe('purge job', () => {
	it('removes every row that references the user after purge_after, keeping audit records', async () => {
		const me = await login({ email: 'pg@test.invalid', handle: 'purged_one' });
		const other = await login({ email: 'keep@test.invalid', handle: 'kept_one' });
		const uid = me.userId;
		await addAccount(uid, 'google', 'g-purge', 'tok');
		await db.insert(schema.consents).values({ userId: uid, kind: 'privacy', version: 'v1' });
		await syncFor(me, 5);
		await syncFor(other, 2);
		const [pb] = await db
			.select()
			.from(schema.personalBests)
			.where(eq(schema.personalBests.userId, uid))
			.limit(1);
		await db
			.insert(schema.proofs)
			.values({ pbId: pb.id, videoUrl: 'https://youtu.be/x', reviewedBy: uid });
		await db.insert(schema.wcaLinks).values({ userId: uid, wcaId: '2018ABCD01', wcaUserId: 9 });
		const [school] = await db
			.insert(schema.schools)
			.values({ name: 'Purge High', psgcCode: '072217000', requestedBy: uid })
			.returning();
		await db.insert(schema.scramblePool).values({ eventId: '333', scramble: 'R', issuedTo: uid });
		const listing = {
			title: 'Cube',
			condition: 'good' as const,
			pricePhp: 100,
			messengerUrl: 'https://m.me/a'
		};
		const [mine] = await db
			.insert(schema.listings)
			.values({ ...listing, sellerId: uid })
			.returning();
		await db
			.insert(schema.listingPhotos)
			.values({ listingId: mine.id, path: 'p/1.webp', position: 0 });
		const [theirs] = await db
			.insert(schema.listings)
			.values({ ...listing, sellerId: other.userId })
			.returning();
		const [txMine] = await db
			.insert(schema.transactions)
			.values({ listingId: mine.id, buyerId: other.userId })
			.returning();
		const [txTheirs] = await db
			.insert(schema.transactions)
			.values({ listingId: theirs.id, buyerId: uid })
			.returning();
		await db
			.insert(schema.sellerRatings)
			.values({ transactionId: txMine.id, raterId: other.userId, sellerId: uid, stars: 5 });
		await db
			.insert(schema.sellerRatings)
			.values({ transactionId: txTheirs.id, raterId: uid, sellerId: other.userId, stars: 4 });
		await db
			.insert(schema.reports)
			.values({ targetType: 'listing', targetId: theirs.id, reporterId: uid, reason: 'spam' });
		const [action] = await db
			.insert(schema.modActions)
			.values({
				modId: other.userId,
				targetType: 'profile',
				targetId: uid,
				targetUserId: uid,
				action: 'warn',
				reason: 'x'
			})
			.returning();
		await db
			.insert(schema.appeals)
			.values({ modActionId: action.id, userId: uid, message: 'please' });

		await softDeleteAccount(db, uid, { now: new Date(Date.now() - 8 * DAY) });
		const auditBefore = await countWhere(db, 'audit_log', 'actor_id', uid);
		expect(auditBefore).toBeGreaterThan(0);

		const result = await purge(db);
		expect(result.users).toEqual([uid]);
		expect(result.photoPaths).toEqual(['p/1.webp']);

		const fks = await userFkColumns();
		expect(fks.length).toBeGreaterThanOrEqual(15);
		for (const [table, column] of fks) {
			expect(await countWhere(db, table, column, uid), `${table}.${column}`).toBe(0);
		}
		expect(await countWhere(db, 'user', 'id', uid)).toBe(0);
		expect(await countWhere(db, 'appeals', 'user_id', uid)).toBe(0);
		expect(await countWhere(db, 'listing_photos', 'listing_id', mine.id)).toBe(0);

		// Kept: audit entries, moderation decisions, the data request (bare ids only).
		expect(await countWhere(db, 'audit_log', 'actor_id', uid)).toBe(auditBefore);
		expect(await countWhere(db, 'audit_log', 'target', `user:${uid}`)).toBeGreaterThan(1);
		expect(await countWhere(db, 'mod_actions', 'target_user_id', uid)).toBe(1);
		const [req] = await db
			.select()
			.from(schema.dataRequests)
			.where(eq(schema.dataRequests.userId, uid));
		expect(req.status).toBe('done');

		// The other member and shared rows survive.
		expect(await countWhere(db, 'profiles', 'user_id', other.userId)).toBe(1);
		expect(await countWhere(db, 'solves', 'user_id', other.userId)).toBe(2);
		expect(await countWhere(db, 'listings', 'id', theirs.id)).toBe(1);
		expect(await countWhere(db, 'schools', 'id', school.id)).toBe(1);
	});

	it('leaves accounts still inside the restore window and drops old expired listings', async () => {
		const me = await login({ email: 'w@test.invalid', handle: 'waiting' });
		await softDeleteAccount(db, me.userId, { now: new Date(Date.now() - 3 * DAY) });
		const listing = {
			title: 'Cube',
			condition: 'good' as const,
			pricePhp: 100,
			messengerUrl: 'https://m.me/a'
		};
		const seller = await login({ email: 's@test.invalid', handle: 'seller_x' });
		await db.insert(schema.listings).values([
			{
				...listing,
				sellerId: seller.userId,
				status: 'expired',
				expiresAt: new Date(Date.now() - 91 * DAY)
			},
			{
				...listing,
				sellerId: seller.userId,
				status: 'expired',
				expiresAt: new Date(Date.now() - 10 * DAY)
			}
		]);
		const result = await purge(db);
		expect(result.users).toEqual([]);
		expect(result.expiredListings).toBe(1);
		expect(await countWhere(db, 'user', 'id', me.userId)).toBe(1);
		expect(await countWhere(db, 'listings', 'seller_id', seller.userId)).toBe(1);
	});
});

describe('purge job: retention', () => {
	const now = new Date('2026-06-01T00:00:00Z');
	const at = (days: number, ms = 0) => new Date(now.getTime() - days * DAY + ms);

	it('deletes only sessions that have expired', async () => {
		const { userId } = await login({ email: 'se@test.invalid' });
		await db.delete(schema.session);
		const row = (id: string, expiresAt: Date) => ({
			id,
			token: id,
			userId,
			expiresAt,
			createdAt: at(1),
			ipAddress: 'hash',
			userAgent: 'UA'
		});
		await db
			.insert(schema.session)
			.values([row('past', at(0, -1)), row('edge', now), row('live', at(0, 1))]);

		const result = await purge(db, now);
		expect(result).toMatchObject({ expiredSessions: 1, clearedSessions: 0 });
		const left = await db.select().from(schema.session).orderBy(asc(schema.session.id));
		expect(left.map((s) => [s.id, s.ipAddress, s.userAgent])).toEqual([
			['edge', 'hash', 'UA'],
			['live', 'hash', 'UA']
		]);
	});

	it('clears IP and browser type on live sessions older than 90 days', async () => {
		const { userId } = await login({ email: 'si@test.invalid' });
		await db.delete(schema.session);
		const row = (id: string, createdAt: Date, ipAddress: string | null = 'hash') => ({
			id,
			token: id,
			userId,
			expiresAt: at(-5),
			createdAt,
			ipAddress,
			userAgent: 'UA'
		});
		await db
			.insert(schema.session)
			.values([
				row('a-old', at(IP_RETENTION_DAYS, -1)),
				row('b-old-no-ip', at(IP_RETENTION_DAYS, -1), null),
				row('c-edge', at(IP_RETENTION_DAYS)),
				row('d-new', at(IP_RETENTION_DAYS, 1))
			]);

		expect(await purge(db, now)).toMatchObject({ expiredSessions: 0, clearedSessions: 2 });
		const left = await db.select().from(schema.session).orderBy(asc(schema.session.id));
		expect(left.map((s) => [s.id, s.ipAddress, s.userAgent])).toEqual([
			['a-old', null, null],
			['b-old-no-ip', null, null],
			['c-edge', 'hash', 'UA'],
			['d-new', 'hash', 'UA']
		]);
		expect(await purge(db, now)).toMatchObject({ clearedSessions: 0 });
	});

	it('clears audit IP hashes after 90 days and deletes audit rows after a year', async () => {
		await db.delete(schema.auditLog);
		const row = (action: string, createdAt: Date) => ({ action, createdAt, ipHash: 'hash' });
		await db
			.insert(schema.auditLog)
			.values([
				row('year-old', at(AUDIT_RETENTION_DAYS, -1)),
				row('year-edge', at(AUDIT_RETENTION_DAYS)),
				row('ip-old', at(IP_RETENTION_DAYS, -1)),
				row('ip-edge', at(IP_RETENTION_DAYS)),
				row('ip-new', at(IP_RETENTION_DAYS, 1))
			]);

		expect(await purge(db, now)).toMatchObject({ clearedAuditIps: 2, deletedAuditRows: 1 });
		const left = await db.select().from(schema.auditLog).orderBy(asc(schema.auditLog.id));
		expect(left.map((r) => [r.action, r.ipHash])).toEqual([
			['year-edge', null],
			['ip-old', null],
			['ip-edge', 'hash'],
			['ip-new', 'hash']
		]);
	});
});

describe('Facebook data deletion callback', () => {
	async function callback(signed: string) {
		const res = (await fbPOST(
			event(
				formRequest('https://cubers.test/api/facebook/data-deletion', { signed_request: signed })
			) as never
		)) as Response;
		return { status: res.status, body: await res.json() };
	}

	async function status(code: string) {
		const out = await run(
			statusLoad,
			event(new Request(`http://x/data-deletion?code=${encodeURIComponent(code)}`))
		);
		return (out as { data: { status: string } }).data.status;
	}

	const signed = (userId: string, secret = FB_SECRET) =>
		signRequest({ algorithm: 'HMAC-SHA256', user_id: userId, issued_at: 1 }, secret);

	it('deletes an account whose only login is Facebook', async () => {
		const me = await login({ email: 'fb@test.invalid', handle: 'fb_only' });
		await db.delete(schema.account).where(eq(schema.account.userId, me.userId));
		await addAccount(me.userId, 'facebook', '1000001', 'fb-token');

		const res = await callback(signed('1000001'));
		expect(res.status).toBe(200);
		expect(res.body.url).toBe(
			`https://cubers.test/data-deletion?code=${res.body.confirmation_code}`
		);
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p.status).toBe('deleted');
		expect(await countWhere(db, 'session', 'user_id', me.userId)).toBe(0);
		const [acc] = await db
			.select()
			.from(schema.account)
			.where(eq(schema.account.userId, me.userId));
		expect(acc.accessToken).toBeNull();
		expect(await status(res.body.confirmation_code)).toBe('in_progress');

		await purge(db, new Date(Date.now() + 8 * DAY));
		expect(await status(res.body.confirmation_code)).toBe('done');
	});

	it('removes only the Facebook link when Google is also linked', async () => {
		const me = await login({ email: 'both@test.invalid', handle: 'two_logins' });
		await addAccount(me.userId, 'google', 'g-1');
		await addAccount(me.userId, 'facebook', '2000002');

		const res = await callback(signed('2000002'));
		expect(res.status).toBe(200);
		const accounts = await db
			.select()
			.from(schema.account)
			.where(eq(schema.account.userId, me.userId));
		expect(accounts.map((a) => a.providerId)).not.toContain('facebook');
		expect(accounts.map((a) => a.providerId)).toContain('google');
		const [p] = await db
			.select()
			.from(schema.profiles)
			.where(eq(schema.profiles.userId, me.userId));
		expect(p).toMatchObject({ status: 'active', notice: 'fb_removed' });
		expect(await status(res.body.confirmation_code)).toBe('done');
	});

	it('answers unknown users with a code and rejects bad signatures', async () => {
		const res = await callback(signed('3000003'));
		expect(res.status).toBe(200);
		const [req] = await db
			.select()
			.from(schema.dataRequests)
			.where(eq(schema.dataRequests.confirmationCode, res.body.confirmation_code));
		expect(req).toMatchObject({ kind: 'fb_delete', fbUserId: '3000003', userId: null });

		expect((await callback(signed('3000003', 'wrong-secret'))).status).toBe(400);
		expect((await callback('garbage')).status).toBe(400);
		const wrongAlg = signRequest({ algorithm: 'HMAC-SHA1', user_id: '1' }, FB_SECRET);
		expect((await callback(wrongAlg)).status).toBe(400);
	});

	it('status page says not found for an unknown code', async () => {
		expect(await status('bad')).toBe('not_found');
		expect(await status('a'.repeat(20))).toBe('not_found');
	});
});
