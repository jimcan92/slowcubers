import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { schema, type Db } from '../db/index.ts';
import { audit } from '../audit.ts';
import { confirmationCode, softDeleteAccount } from './deletion.ts';

export interface SignedRequestPayload {
	algorithm: string;
	user_id: string;
	issued_at?: number;
	[key: string]: unknown;
}

export type SignedRequestResult =
	| { ok: true; payload: SignedRequestPayload }
	| { ok: false; reason: 'malformed' | 'bad_signature' | 'bad_algorithm' };

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** Verifies Meta's `signed_request` (`<sig>.<payload>`, base64url, HMAC-SHA256 with the app secret). */
export function parseSignedRequest(signed: string, secret: string): SignedRequestResult {
	if (!secret) return { ok: false, reason: 'bad_signature' };
	const parts = signed.split('.');
	if (parts.length !== 2 || !B64URL.test(parts[0]) || !B64URL.test(parts[1])) {
		return { ok: false, reason: 'malformed' };
	}
	const [sigPart, payloadPart] = parts;
	const sig = Buffer.from(sigPart, 'base64url');
	const expected = createHmac('sha256', secret).update(payloadPart).digest();
	if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) {
		return { ok: false, reason: 'bad_signature' };
	}
	let payload: unknown;
	try {
		payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
	} catch {
		return { ok: false, reason: 'malformed' };
	}
	if (!payload || typeof payload !== 'object') return { ok: false, reason: 'malformed' };
	const p = payload as Partial<SignedRequestPayload>;
	if (typeof p.algorithm !== 'string' || p.algorithm.toUpperCase() !== 'HMAC-SHA256') {
		return { ok: false, reason: 'bad_algorithm' };
	}
	if (typeof p.user_id !== 'string' || !/^[0-9A-Za-z_-]{1,64}$/.test(p.user_id)) {
		return { ok: false, reason: 'malformed' };
	}
	return { ok: true, payload: p as SignedRequestPayload };
}

/** Test helper: builds a signed_request the way Meta does. */
export function signRequest(payload: object, secret: string): string {
	const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
	const sig = createHmac('sha256', secret).update(body).digest('base64url');
	return `${sig}.${body}`;
}

export type FbDeletionOutcome = 'no_match' | 'account_deleted' | 'link_removed';

/**
 * Meta data deletion callback. Only-Facebook accounts are deleted like a member's own delete;
 * accounts with another login lose only the Facebook link and see a notice on next visit.
 * A `data_requests` row is created in every case so the status page can answer.
 */
export async function handleFacebookDeletion(
	db: Db,
	fbUserId: string,
	opts: { ip?: string | null; now?: Date } = {}
): Promise<{ code: string; outcome: FbDeletionOutcome }> {
	const now = opts.now ?? new Date();
	const [fbAccount] = await db
		.select({ id: schema.account.id, userId: schema.account.userId })
		.from(schema.account)
		.where(and(eq(schema.account.providerId, 'facebook'), eq(schema.account.accountId, fbUserId)));

	const done = async (userId: string | null, outcome: FbDeletionOutcome) => {
		const code = confirmationCode();
		await db.insert(schema.dataRequests).values({
			userId,
			fbUserId,
			kind: 'fb_delete',
			confirmationCode: code,
			status: 'done',
			doneAt: now
		});
		return { code, outcome };
	};

	if (!fbAccount) return done(null, 'no_match');
	const userId = fbAccount.userId;

	const accounts = await db
		.select({ id: schema.account.id })
		.from(schema.account)
		.where(eq(schema.account.userId, userId));

	if (accounts.length > 1) {
		await db.transaction(async (tx) => {
			await tx.delete(schema.account).where(eq(schema.account.id, fbAccount.id));
			await tx
				.update(schema.profiles)
				.set({ notice: 'fb_removed' })
				.where(eq(schema.profiles.userId, userId));
			await audit(tx as unknown as Db, {
				actorId: null,
				action: 'account.fb_unlink',
				target: `user:${userId}`,
				ip: opts.ip
			});
		});
		return done(userId, 'link_removed');
	}

	// Facebook is the only login. Drop its tokens now; the rest follows the normal deletion.
	await db
		.update(schema.account)
		.set({ accessToken: null, refreshToken: null, idToken: null })
		.where(eq(schema.account.id, fbAccount.id));

	const [profile] = await db
		.select({ status: schema.profiles.status })
		.from(schema.profiles)
		.where(eq(schema.profiles.userId, userId));
	if (!profile) {
		await db.delete(schema.user).where(eq(schema.user.id, userId));
		await audit(db, { actorId: null, action: 'account.fb_delete', target: `user:${userId}` });
		return done(userId, 'account_deleted');
	}
	if (profile.status === 'deleted') {
		const [existing] = await db
			.select({ code: schema.dataRequests.confirmationCode })
			.from(schema.dataRequests)
			.where(
				and(
					eq(schema.dataRequests.userId, userId),
					inArray(schema.dataRequests.kind, ['delete', 'fb_delete']),
					ne(schema.dataRequests.status, 'done')
				)
			)
			.orderBy(desc(schema.dataRequests.createdAt))
			.limit(1);
		if (existing) return { code: existing.code, outcome: 'account_deleted' };
	}
	const { code } = await softDeleteAccount(db, userId, {
		kind: 'fb_delete',
		fbUserId,
		ip: opts.ip,
		now
	});
	return { code, outcome: 'account_deleted' };
}

export type RequestStatus = 'received' | 'in_progress' | 'done' | 'not_found';

export async function dataRequestStatus(db: Db, code: string): Promise<RequestStatus> {
	if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) return 'not_found';
	const [row] = await db
		.select({ status: schema.dataRequests.status })
		.from(schema.dataRequests)
		.where(eq(schema.dataRequests.confirmationCode, code));
	return row?.status ?? 'not_found';
}
