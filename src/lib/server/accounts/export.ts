import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/index.ts';
import { exportFriends } from '../friends.ts';

const PAGE = 1000;

const solveColumns = {
	id: schema.solves.id,
	clientId: schema.solves.clientId,
	eventId: schema.solves.eventId,
	timeMs: schema.solves.timeMs,
	penalty: schema.solves.penalty,
	inspectionMs: schema.solves.inspectionMs,
	scramble: schema.solves.scramble,
	source: schema.solves.source,
	ranked: schema.solves.ranked,
	/** '' only tells the devices that it was removed. */
	comment: sql<string | null>`nullif(${schema.solves.comment}, '')`,
	createdAt: schema.solves.createdAt,
	syncedAt: schema.solves.syncedAt,
	changedAt: schema.solves.changedAt
};

/** Own solves in id order, one page at a time, so memory stays flat for big histories. */
export async function* solvePages(db: Db, userId: string) {
	let after = 0;
	for (;;) {
		const rows = await db
			.select(solveColumns)
			.from(schema.solves)
			.where(and(eq(schema.solves.userId, userId), gt(schema.solves.id, after)))
			.orderBy(asc(schema.solves.id))
			.limit(PAGE);
		if (rows.length === 0) return;
		yield rows;
		after = rows[rows.length - 1].id;
		if (rows.length < PAGE) return;
	}
}

/** Everything except solves; no tokens, passwords or IP hashes. */
export async function exportSummary(db: Db, userId: string) {
	const [user] = await db
		.select({
			id: schema.user.id,
			name: schema.user.name,
			email: schema.user.email,
			createdAt: schema.user.createdAt
		})
		.from(schema.user)
		.where(eq(schema.user.id, userId));
	const [profile] = await db
		.select()
		.from(schema.profiles)
		.where(eq(schema.profiles.userId, userId));
	const accounts = await db
		.select({ provider: schema.account.providerId, createdAt: schema.account.createdAt })
		.from(schema.account)
		.where(eq(schema.account.userId, userId));
	const consents = await db
		.select({
			kind: schema.consents.kind,
			version: schema.consents.version,
			acceptedAt: schema.consents.acceptedAt
		})
		.from(schema.consents)
		.where(eq(schema.consents.userId, userId));
	const practiceSessions = await db
		.select({
			id: schema.practiceSessions.id,
			eventId: schema.practiceSessions.eventId,
			name: schema.practiceSessions.name,
			createdAt: schema.practiceSessions.createdAt
		})
		.from(schema.practiceSessions)
		.where(eq(schema.practiceSessions.userId, userId));
	const personalBests = await db
		.select({
			eventId: schema.personalBests.eventId,
			kind: schema.personalBests.kind,
			valueMs: schema.personalBests.valueMs,
			achievedAt: schema.personalBests.achievedAt,
			status: schema.personalBests.status
		})
		.from(schema.personalBests)
		.where(eq(schema.personalBests.userId, userId))
		.orderBy(asc(schema.personalBests.achievedAt));
	const mb = schema.memberBests;
	const memberBests = await db
		.select({
			eventId: mb.eventId,
			singleMs: mb.singleMs,
			singleAt: mb.singleAt,
			ao5Ms: mb.ao5Ms,
			ao5At: mb.ao5At,
			ao12Ms: mb.ao12Ms,
			ao12At: mb.ao12At
		})
		.from(mb)
		.where(eq(mb.userId, userId));
	const wcaLinks = await db
		.select({
			wcaId: schema.wcaLinks.wcaId,
			status: schema.wcaLinks.status,
			verifiedAt: schema.wcaLinks.verifiedAt,
			unlinkedAt: schema.wcaLinks.unlinkedAt
		})
		.from(schema.wcaLinks)
		.where(eq(schema.wcaLinks.userId, userId));
	const listings = await db
		.select()
		.from(schema.listings)
		.where(eq(schema.listings.sellerId, userId));
	const reports = await db
		.select({
			targetType: schema.reports.targetType,
			targetId: schema.reports.targetId,
			reason: schema.reports.reason,
			note: schema.reports.note,
			status: schema.reports.status,
			createdAt: schema.reports.createdAt
		})
		.from(schema.reports)
		.where(eq(schema.reports.reporterId, userId));
	const dataRequests = await db
		.select({
			kind: schema.dataRequests.kind,
			status: schema.dataRequests.status,
			confirmationCode: schema.dataRequests.confirmationCode,
			createdAt: schema.dataRequests.createdAt,
			doneAt: schema.dataRequests.doneAt
		})
		.from(schema.dataRequests)
		.where(eq(schema.dataRequests.userId, userId));
	const friends = await exportFriends(db, userId);
	return {
		user,
		profile: profile ?? null,
		accounts,
		consents,
		practiceSessions,
		personalBests,
		memberBests,
		wcaLinks,
		listings,
		reports,
		...friends,
		dataRequests
	};
}

const enc = new TextEncoder();

/** Pull-based stream: the next chunk is produced only when the client reads. */
function toStream(chunks: AsyncGenerator<string>): ReadableStream<Uint8Array> {
	return new ReadableStream({
		async pull(controller) {
			try {
				const { value, done } = await chunks.next();
				if (done) controller.close();
				else controller.enqueue(enc.encode(value));
			} catch (err) {
				controller.error(err);
			}
		},
		async cancel() {
			await chunks.return(undefined);
		}
	});
}

async function* jsonChunks(db: Db, userId: string, now: Date) {
	const summary = await exportSummary(db, userId);
	const head = JSON.stringify({ exportedAt: now.toISOString(), ...summary });
	yield `${head.slice(0, -1)},"solves":[`;
	let first = true;
	for await (const page of solvePages(db, userId)) {
		const chunk = page.map((s) => JSON.stringify(s)).join(',');
		yield first ? chunk : `,${chunk}`;
		first = false;
	}
	yield ']}\n';
}

/** `{ exportedAt, ...summary, solves: [...] }` streamed as JSON. */
export function exportJsonStream(db: Db, userId: string, now = new Date()) {
	return toStream(jsonChunks(db, userId, now));
}

const CSV_HEADER = [
	'created_at',
	'event',
	'time_ms',
	'penalty',
	'result_ms',
	'inspection_ms',
	'source',
	'scramble',
	'client_id',
	'comment'
];

export function csvCell(value: unknown): string {
	if (value === null || value === undefined) return '';
	let s = value instanceof Date ? value.toISOString() : String(value);
	// Neutralise spreadsheet formulas.
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function* csvChunks(db: Db, userId: string) {
	yield CSV_HEADER.join(',') + '\n';
	for await (const page of solvePages(db, userId)) {
		const lines = page.map((s) => {
			const result =
				s.penalty === 'dnf' ? 'DNF' : s.penalty === 'plus2' ? s.timeMs + 2000 : s.timeMs;
			return [
				s.createdAt,
				s.eventId,
				s.timeMs,
				s.penalty,
				result,
				s.inspectionMs,
				s.source,
				s.scramble,
				s.clientId,
				s.comment
			]
				.map(csvCell)
				.join(',');
		});
		yield lines.join('\n') + '\n';
	}
}

export function solvesCsvStream(db: Db, userId: string) {
	return toStream(csvChunks(db, userId));
}
