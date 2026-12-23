import { randomBytes } from 'node:crypto';
import { and, eq, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/index.ts';
import { audit } from '../audit.ts';
import { expireRequests } from '../friend-expiry.ts';

export const RESTORE_DAYS = 7;
export const EXPIRED_LISTING_DAYS = 90;
/** Promised on /privacy: hashed IP and browser type 90 days, audit log 1 year. */
export const IP_RETENTION_DAYS = 90;
export const AUDIT_RETENTION_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export function confirmationCode(): string {
	return randomBytes(12).toString('base64url');
}

type DeleteKind = 'delete' | 'fb_delete';

/**
 * Soft-deletes an account: profile hidden (from friends too, by its status), listings hidden, WCA unlinked, every session revoked.
 * Everything is purged by the purge job after RESTORE_DAYS unless the member restores it.
 */
export async function softDeleteAccount(
	db: Db,
	userId: string,
	opts: { kind?: DeleteKind; fbUserId?: string | null; ip?: string | null; now?: Date } = {}
): Promise<{ code: string }> {
	const now = opts.now ?? new Date();
	const code = confirmationCode();
	await db.transaction(async (tx) => {
		await tx
			.update(schema.profiles)
			.set({
				status: 'deleted',
				// Deleting again (Facebook may ask too) must not overwrite it with 'deleted'.
				statusBeforeDeletion: sql`case when ${schema.profiles.status} = 'deleted'
					then ${schema.profiles.statusBeforeDeletion} else ${schema.profiles.status} end`,
				deletedAt: now,
				purgeAfter: new Date(now.getTime() + RESTORE_DAYS * DAY_MS)
			})
			.where(eq(schema.profiles.userId, userId));
		await tx
			.update(schema.listings)
			.set({ status: 'hidden' })
			.where(and(eq(schema.listings.sellerId, userId), ne(schema.listings.status, 'hidden')));
		await tx
			.update(schema.wcaLinks)
			.set({ status: 'unlinked', unlinkedAt: now })
			.where(and(eq(schema.wcaLinks.userId, userId), eq(schema.wcaLinks.status, 'active')));
		await tx.delete(schema.session).where(eq(schema.session.userId, userId));
		await tx.insert(schema.dataRequests).values({
			userId,
			fbUserId: opts.fbUserId ?? null,
			kind: opts.kind ?? 'delete',
			confirmationCode: code,
			status: 'in_progress'
		});
		await audit(tx as unknown as Db, {
			actorId: userId,
			action: opts.kind === 'fb_delete' ? 'account.fb_delete' : 'account.delete',
			target: `user:${userId}`,
			ip: opts.ip
		});
	});
	return { code };
}

export type RestoreResult = 'restored' | 'not_deleted' | 'expired';

/**
 * Undo a soft delete within RESTORE_DAYS. Listings stay hidden; WCA must be claimed again.
 * A ban or a limit that has not ended comes back too.
 */
export async function restoreAccount(
	db: Db,
	userId: string,
	opts: { ip?: string | null; now?: Date } = {}
): Promise<RestoreResult> {
	const now = opts.now ?? new Date();
	const [profile] = await db
		.select()
		.from(schema.profiles)
		.where(eq(schema.profiles.userId, userId));
	if (!profile || profile.status !== 'deleted') return 'not_deleted';
	if (!profile.purgeAfter || profile.purgeAfter <= now) return 'expired';
	const { statusBeforeDeletion, limitedUntil } = profile;
	const limitOver = statusBeforeDeletion === 'limited' && !!limitedUntil && limitedUntil <= now;
	await db.transaction(async (tx) => {
		await tx
			.update(schema.profiles)
			.set({
				// Null: deleted before the status was kept.
				status: limitOver ? 'active' : (statusBeforeDeletion ?? 'active'),
				limitedUntil: limitOver ? null : limitedUntil,
				statusBeforeDeletion: null,
				deletedAt: null,
				purgeAfter: null
			})
			.where(eq(schema.profiles.userId, userId));
		await tx
			.update(schema.dataRequests)
			.set({ status: 'done', doneAt: now })
			.where(
				and(
					eq(schema.dataRequests.userId, userId),
					inArray(schema.dataRequests.kind, ['delete', 'fb_delete']),
					ne(schema.dataRequests.status, 'done')
				)
			);
		await audit(tx as unknown as Db, {
			actorId: userId,
			action: 'account.restore',
			target: `user:${userId}`,
			ip: opts.ip
		});
	});
	return 'restored';
}

export interface PurgeResult {
	users: string[];
	photoPaths: string[];
	expiredListings: number;
	expiredSessions: number;
	/** Live sessions whose hashed IP and browser type were cleared. */
	clearedSessions: number;
	/** Audit rows kept without their hashed IP. */
	clearedAuditIps: number;
	deletedAuditRows: number;
	/** What went wrong without stopping the rest. The next run tries it again. */
	failures: string[];
}

type RetentionResult = Pick<
	PurgeResult,
	'expiredSessions' | 'clearedSessions' | 'clearedAuditIps' | 'deletedAuditRows'
>;

/** Applies the retention periods for sessions and the audit log. */
async function applyRetention(db: Db, now: Date): Promise<RetentionResult> {
	const ipCutoff = new Date(now.getTime() - IP_RETENTION_DAYS * DAY_MS);
	const auditCutoff = new Date(now.getTime() - AUDIT_RETENTION_DAYS * DAY_MS);
	const { session, auditLog } = schema;

	const expired = await db
		.delete(session)
		.where(lt(session.expiresAt, now))
		.returning({ id: session.id });
	// A session in regular use keeps being extended, so it can outlive the IP retention.
	const cleared = await db
		.update(session)
		.set({ ipAddress: null, userAgent: null })
		.where(
			and(
				lt(session.createdAt, ipCutoff),
				or(isNotNull(session.ipAddress), isNotNull(session.userAgent))
			)
		)
		.returning({ id: session.id });
	const deletedAudit = await db
		.delete(auditLog)
		.where(lt(auditLog.createdAt, auditCutoff))
		.returning({ id: auditLog.id });
	const clearedAudit = await db
		.update(auditLog)
		.set({ ipHash: null })
		.where(and(lt(auditLog.createdAt, ipCutoff), isNotNull(auditLog.ipHash)))
		.returning({ id: auditLog.id });

	return {
		expiredSessions: expired.length,
		clearedSessions: cleared.length,
		clearedAuditIps: clearedAudit.length,
		deletedAuditRows: deletedAudit.length
	};
}

/** drizzle wraps the error of Postgres, which says what happened. */
function reason(e: unknown): string {
	while (e instanceof Error && e.cause) e = e.cause;
	return e instanceof Error ? e.message : String(e);
}

/**
 * Hard-deletes accounts past `purge_after` (every row that references the user goes with the
 * `user` row through ON DELETE CASCADE / SET NULL) and expired listings older than 90 days.
 * Appeals (no FK) are deleted too. `mod_actions`, `audit_log` and `data_requests` keep the bare user id as abuse/legal records.
 * Friend requests nobody accepted go after REQUEST_DAYS.
 * Sessions and the audit log are trimmed to the periods promised on /privacy.
 * Returns the storage paths of deleted photos so the caller can remove the files.
 */
export async function purge(db: Db, now = new Date()): Promise<PurgeResult> {
	// First, so a failure here cannot lose the photo paths of accounts already deleted below.
	const retention = await applyRetention(db, now);
	const failures: string[] = [];
	// Accounts must be erased whatever happens here.
	await db
		.transaction((tx) => expireRequests(tx as unknown as Db, now))
		.catch((e) => failures.push(`friend requests did not expire: ${reason(e)}`));

	const due = await db
		.select({ userId: schema.profiles.userId })
		.from(schema.profiles)
		.where(
			and(
				eq(schema.profiles.status, 'deleted'),
				isNotNull(schema.profiles.purgeAfter),
				lt(schema.profiles.purgeAfter, now)
			)
		);
	const users = due.map((r) => r.userId);
	const photoPaths: string[] = [];

	for (const userId of users) {
		await db.transaction(async (tx) => {
			const photos = await tx
				.select({ path: schema.listingPhotos.path })
				.from(schema.listingPhotos)
				.innerJoin(schema.listings, eq(schema.listings.id, schema.listingPhotos.listingId))
				.where(eq(schema.listings.sellerId, userId));
			photoPaths.push(...photos.map((p) => p.path));
			await tx.delete(schema.appeals).where(eq(schema.appeals.userId, userId));
			await tx.delete(schema.user).where(eq(schema.user.id, userId));
			await tx
				.update(schema.dataRequests)
				.set({ status: 'done', doneAt: now })
				.where(and(eq(schema.dataRequests.userId, userId), ne(schema.dataRequests.status, 'done')));
			await audit(tx as unknown as Db, {
				actorId: null,
				action: 'account.purge',
				target: `user:${userId}`
			});
		});
	}

	const cutoff = new Date(now.getTime() - EXPIRED_LISTING_DAYS * DAY_MS);
	const old = await db
		.select({ id: schema.listings.id })
		.from(schema.listings)
		.where(
			and(
				eq(schema.listings.status, 'expired'),
				isNotNull(schema.listings.expiresAt),
				lt(schema.listings.expiresAt, cutoff)
			)
		);
	if (old.length) {
		const ids = old.map((l) => l.id);
		const photos = await db
			.select({ path: schema.listingPhotos.path })
			.from(schema.listingPhotos)
			.where(inArray(schema.listingPhotos.listingId, ids));
		photoPaths.push(...photos.map((p) => p.path));
		await db.delete(schema.listings).where(inArray(schema.listings.id, ids));
	}
	return { users, photoPaths, expiredListings: old.length, ...retention, failures };
}
