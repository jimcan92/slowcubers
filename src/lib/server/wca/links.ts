import { and, asc, eq, gte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit } from '../audit.ts';
import { isUniqueViolation } from '../db/errors.ts';
import { schema, type Db } from '../db/index.ts';
import { formatWcaResult } from './format.ts';
import { WCA_ID_RE, type WcaMe } from './oauth.ts';

export type ClaimResult =
	| { kind: 'claimed'; wcaId: string }
	| { kind: 'already_yours'; wcaId: string }
	| { kind: 'no_wca_id' }
	| { kind: 'taken'; wcaId: string; wcaUserId: number }
	| { kind: 'has_other'; wcaId: string };

type LinkRow = typeof schema.wcaLinks.$inferSelect;

export async function activeLinkFor(db: Db, userId: string): Promise<LinkRow | null> {
	const [row] = await db
		.select()
		.from(schema.wcaLinks)
		.where(and(eq(schema.wcaLinks.userId, userId), eq(schema.wcaLinks.status, 'active')))
		.limit(1);
	return row ?? null;
}

async function activeLinkForWcaId(db: Db, wcaId: string): Promise<LinkRow | null> {
	const [row] = await db
		.select()
		.from(schema.wcaLinks)
		.where(and(eq(schema.wcaLinks.wcaId, wcaId), eq(schema.wcaLinks.status, 'active')))
		.limit(1);
	return row ?? null;
}

async function evaluate(db: Db, userId: string, wcaId: string, wcaUserId: number) {
	const mine = await activeLinkFor(db, userId);
	if (mine) {
		return mine.wcaId === wcaId
			? ({ kind: 'already_yours', wcaId } as const)
			: ({ kind: 'has_other', wcaId: mine.wcaId } as const);
	}
	const other = await activeLinkForWcaId(db, wcaId);
	if (other) return { kind: 'taken', wcaId, wcaUserId } as const;
	return null;
}

/** Applies the result of a verified WCA login. Never stores anything but the IDs. */
export async function claimWcaId(
	db: Db,
	userId: string,
	me: WcaMe,
	ip: string | null = null
): Promise<ClaimResult> {
	if (!me.wcaId || !WCA_ID_RE.test(me.wcaId)) return { kind: 'no_wca_id' };
	const wcaId = me.wcaId;

	const before = await evaluate(db, userId, wcaId, me.id);
	if (before?.kind === 'already_yours') {
		await db
			.update(schema.wcaLinks)
			.set({ verifiedAt: new Date(), wcaUserId: me.id })
			.where(and(eq(schema.wcaLinks.userId, userId), eq(schema.wcaLinks.status, 'active')));
		return before;
	}
	if (before) return before;

	try {
		await db.insert(schema.wcaLinks).values({ userId, wcaId, wcaUserId: me.id, status: 'active' });
	} catch (err) {
		// Lost a race with another claim: report what the indexes now say.
		if (!isUniqueViolation(err)) throw err;
		const after = await evaluate(db, userId, wcaId, me.id);
		if (after) return after;
		throw err;
	}
	await audit(db, { actorId: userId, action: 'wca.claim', target: wcaId, ip });
	return { kind: 'claimed', wcaId };
}

export async function unlinkWca(
	db: Db,
	userId: string,
	ip: string | null = null
): Promise<{ ok: true; wcaId: string } | { ok: false }> {
	const rows = await db
		.update(schema.wcaLinks)
		.set({ status: 'unlinked', unlinkedAt: new Date() })
		.where(and(eq(schema.wcaLinks.userId, userId), eq(schema.wcaLinks.status, 'active')))
		.returning({ wcaId: schema.wcaLinks.wcaId });
	if (rows.length === 0) return { ok: false };
	await audit(db, { actorId: userId, action: 'wca.unlink', target: rows[0].wcaId, ip });
	return { ok: true, wcaId: rows[0].wcaId };
}

export async function setHideWcaId(db: Db, userId: string, hide: boolean): Promise<void> {
	await db
		.update(schema.profiles)
		.set({ hideWcaId: hide })
		.where(eq(schema.profiles.userId, userId));
}

// ---------------------------------------------------------------- disputes

/** Report target id for a WCA link dispute: `<wcaId>:<claimant's WCA user id>`. */
export const disputeTarget = (wcaId: string, wcaUserId: number) => `${wcaId}:${wcaUserId}`;

export function parseDisputeTarget(target: string): { wcaId: string; wcaUserId: number } | null {
	const m = /^([0-9]{4}[A-Z]{4}[0-9]{2}):([1-9][0-9]{0,9})$/.exec(target);
	return m ? { wcaId: m[1], wcaUserId: Number(m[2]) } : null;
}

export const DISPUTES_PER_DAY = 3;

export const disputeFormSchema = z.object({
	reason: z.enum(['mine', 'impersonation'], 'Pick a reason.'),
	note: z
		.string()
		.trim()
		.min(10, 'Tell the moderators a little more (at least 10 characters).')
		.max(500, 'Keep it under 500 characters.')
});
export type DisputeForm = z.infer<typeof disputeFormSchema>;

export type DisputeResult =
	| { ok: true; reportId: number }
	| { ok: false; error: 'rate_limited' | 'already_filed' | 'not_taken' };

/**
 * Files a dispute for a WCA ID the claimant just proved (WCA login) but another account holds.
 * Callers must pass the WCA user id from that verified login, never user input.
 */
export async function fileWcaDispute(
	db: Db,
	input: { userId: string; wcaId: string; wcaUserId: number; form: DisputeForm },
	ip: string | null = null
): Promise<DisputeResult> {
	const holder = await activeLinkForWcaId(db, input.wcaId);
	if (!holder || holder.userId === input.userId) return { ok: false, error: 'not_taken' };

	const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const recent = await db.$count(
		schema.reports,
		and(
			eq(schema.reports.reporterId, input.userId),
			eq(schema.reports.targetType, 'wca_link'),
			gte(schema.reports.createdAt, since)
		)
	);
	if (recent >= DISPUTES_PER_DAY) return { ok: false, error: 'rate_limited' };

	let reportId: number;
	try {
		const [row] = await db
			.insert(schema.reports)
			.values({
				targetType: 'wca_link',
				targetId: disputeTarget(input.wcaId, input.wcaUserId),
				reporterId: input.userId,
				reason: input.form.reason === 'impersonation' ? 'scam' : 'other',
				note: input.form.note
			})
			.returning({ id: schema.reports.id });
		reportId = row.id;
	} catch (err) {
		if (isUniqueViolation(err)) return { ok: false, error: 'already_filed' };
		throw err;
	}
	await audit(db, {
		actorId: input.userId,
		action: 'wca.dispute',
		target: `report:${reportId}`,
		ip
	});
	return { ok: true, reportId };
}

export type ResolveResult =
	| { ok: true; decision: 'upheld' | 'rejected' }
	| { ok: false; error: 'not_found' | 'not_open' | 'claimant_has_other' | 'claimant_gone' };

/**
 * Moderator decision on a WCA link dispute. Upheld: the current holder's link is revoked and the
 * claimant gets an active link (their WCA login is the proof). Both users get a notice.
 */
export async function resolveWcaDispute(
	db: Db,
	reportId: number,
	decision: 'upheld' | 'rejected',
	modId: string
): Promise<ResolveResult> {
	return db.transaction(async (tx) => {
		const [report] = await tx
			.select()
			.from(schema.reports)
			.where(and(eq(schema.reports.id, reportId), eq(schema.reports.targetType, 'wca_link')))
			.for('update');
		const target = report ? parseDisputeTarget(report.targetId) : null;
		if (!report || !target) return { ok: false, error: 'not_found' } as const;
		if (report.status !== 'open') return { ok: false, error: 'not_open' } as const;
		const claimantId = report.reporterId;
		if (!claimantId) return { ok: false, error: 'claimant_gone' } as const;
		const now = new Date();

		if (decision === 'rejected') {
			await tx
				.update(schema.reports)
				.set({ status: 'dismissed', handledBy: modId, handledAt: now })
				.where(eq(schema.reports.id, reportId));
			await tx.insert(schema.modActions).values({
				modId,
				targetType: 'wca_link',
				targetId: target.wcaId,
				targetUserId: claimantId,
				action: 'wca_dispute.reject',
				reason: `report:${reportId}`
			});
			await tx
				.update(schema.profiles)
				.set({ notice: 'wca_dispute_rejected' })
				.where(eq(schema.profiles.userId, claimantId));
			await audit(tx as unknown as Db, {
				actorId: modId,
				action: 'wca.dispute_reject',
				target: `report:${reportId}`
			});
			return { ok: true, decision } as const;
		}

		const [claimantLink] = await tx
			.select({ wcaId: schema.wcaLinks.wcaId })
			.from(schema.wcaLinks)
			.where(
				and(
					eq(schema.wcaLinks.userId, claimantId),
					eq(schema.wcaLinks.status, 'active'),
					ne(schema.wcaLinks.wcaId, target.wcaId)
				)
			);
		if (claimantLink) return { ok: false, error: 'claimant_has_other' } as const;

		const revoked = await tx
			.update(schema.wcaLinks)
			.set({ status: 'revoked', unlinkedAt: now })
			.where(and(eq(schema.wcaLinks.wcaId, target.wcaId), eq(schema.wcaLinks.status, 'active')))
			.returning({ userId: schema.wcaLinks.userId });
		const oldUserId = revoked.find((r) => r.userId !== claimantId)?.userId ?? null;

		await tx.insert(schema.wcaLinks).values({
			userId: claimantId,
			wcaId: target.wcaId,
			wcaUserId: target.wcaUserId,
			status: 'active',
			verifiedAt: report.createdAt
		});
		await tx
			.update(schema.reports)
			.set({ status: 'actioned', handledBy: modId, handledAt: now })
			.where(eq(schema.reports.id, reportId));
		await tx.insert(schema.modActions).values({
			modId,
			targetType: 'wca_link',
			targetId: target.wcaId,
			targetUserId: oldUserId,
			action: 'wca_link.revoke',
			reason: `Dispute upheld (report:${reportId}); the claimant logged in to WCA.`
		});
		if (oldUserId) {
			await tx
				.update(schema.profiles)
				.set({ notice: 'wca_revoked' })
				.where(eq(schema.profiles.userId, oldUserId));
		}
		await tx
			.update(schema.profiles)
			.set({ notice: 'wca_dispute_upheld' })
			.where(eq(schema.profiles.userId, claimantId));
		await audit(tx as unknown as Db, {
			actorId: modId,
			action: 'wca.dispute_uphold',
			target: `report:${reportId}`
		});
		return { ok: true, decision } as const;
	});
}

// ---------------------------------------------------------------- official results

export interface OfficialResult {
	eventId: string;
	eventName: string;
	single: string | null;
	average: string | null;
	rankSingle: number | null;
	rankAverage: number | null;
}

export interface OfficialPerson {
	wcaId: string;
	name: string;
	countryId: string;
	missingSince: string | null;
	results: OfficialResult[];
}

/** Imported person + ranks for a WCA ID, or null before the first import that includes it. */
export async function officialPerson(db: Db, wcaId: string): Promise<OfficialPerson | null> {
	const [person] = await db
		.select()
		.from(schema.wcaPersons)
		.where(eq(schema.wcaPersons.wcaId, wcaId));
	if (!person) return null;
	const rows = await db
		.select({
			eventId: schema.wcaRanks.eventId,
			eventName: schema.events.name,
			bestSingle: schema.wcaRanks.bestSingle,
			bestAverage: schema.wcaRanks.bestAverage,
			rankSingle: schema.wcaRanks.countryRankSingle,
			rankAverage: schema.wcaRanks.countryRankAverage
		})
		.from(schema.wcaRanks)
		.innerJoin(schema.events, eq(schema.events.id, schema.wcaRanks.eventId))
		.where(eq(schema.wcaRanks.wcaId, wcaId))
		.orderBy(asc(schema.events.sortOrder));
	return {
		wcaId: person.wcaId,
		name: person.name,
		countryId: person.countryId,
		missingSince: person.missingSince,
		results: rows.map((r) => ({
			eventId: r.eventId,
			eventName: r.eventName,
			single: formatWcaResult(r.eventId, r.bestSingle, 'single'),
			average: formatWcaResult(r.eventId, r.bestAverage, 'average'),
			rankSingle: r.rankSingle,
			rankAverage: r.rankAverage
		}))
	};
}

/** Latest export date in the database (`YYYY-MM-DD`), or null before the first import. */
export async function latestExportDate(db: Db): Promise<string | null> {
	const [row] = await db
		.select({ d: sql<string | null>`max(${schema.wcaPersons.exportDate})::text` })
		.from(schema.wcaPersons);
	return row?.d ?? null;
}
