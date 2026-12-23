import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '../db/index.ts';
import { formatWcaResult, wcaPersonUrl } from './format.ts';
import { recordRun } from './import.ts';
import { latestExportDate } from './links.ts';
import { wcaBaseUrl, WCA_TIMEOUT_MS } from './oauth.ts';
import { WCA_ASIA, WCA_PH_COUNTRY } from './official.ts';

/**
 * Current world, Asian and Philippine records from the WCA records API. It gives values only, so
 * the holders are looked up in the imported ranks.
 */

export const RECORDS_JOB = 'wca-records';
export const RECORD_SCOPES = ['world', 'asia', 'ph'] as const;
export const RESULT_TYPES = ['single', 'average'] as const;
export type RecordScope = (typeof RECORD_SCOPES)[number];
export type ResultType = (typeof RESULT_TYPES)[number];

// ---------------------------------------------------------------- the API answer

/** Event id -> results; read per event, since retired events (magic, 333ft…) are ignored. */
const section = z.record(z.string(), z.unknown());
const recordsSchema = z.object({
	world_records: section,
	continental_records: z.object({ [WCA_ASIA]: section }),
	national_records: z.object({ [WCA_PH_COUNTRY]: section })
});
const best = z.number().int().positive().nullish();
const resultsSchema = z.object({ single: best, average: best });

export interface RecordValue {
	scope: RecordScope;
	eventId: string;
	type: ResultType;
	best: number;
}

/** The records of our events; throws when the answer is not usable or incomplete. */
export function parseRecords(body: unknown, eventIds: string[]): RecordValue[] {
	const data = recordsSchema.parse(body);
	const sections = {
		world: data.world_records,
		asia: data.continental_records[WCA_ASIA],
		ph: data.national_records[WCA_PH_COUNTRY]
	};
	const out: RecordValue[] = [];
	for (const scope of RECORD_SCOPES) {
		const before = out.length;
		for (const eventId of eventIds) {
			const raw = sections[scope][eventId];
			const results = raw === undefined ? {} : resultsSchema.parse(raw);
			if (scope === 'world' && !results.single) {
				throw new Error(`records: no world single for ${eventId}`);
			}
			for (const type of RESULT_TYPES) {
				const value = results[type];
				if (value) out.push({ scope, eventId, type, best: value });
			}
		}
		if (out.length === before) throw new Error(`records: nothing for ${scope}`);
	}
	return out;
}

async function fetchRecords(fetchImpl: typeof fetch, baseUrl: string): Promise<unknown> {
	const res = await fetchImpl(`${baseUrl}/api/v0/records`, {
		headers: { accept: 'application/json', 'user-agent': 'wca-records-sync/1.0' },
		signal: AbortSignal.timeout(WCA_TIMEOUT_MS)
	});
	if (!res.ok) throw new Error(`records: HTTP ${res.status}`);
	return res.json();
}

// ---------------------------------------------------------------- the job

export interface RecordsOptions {
	db: Db;
	fetchImpl?: typeof fetch;
	baseUrl?: string;
	/** Accept an answer without some of the stored records, and remove those. */
	force?: boolean;
	log?: (msg: string) => void;
}

export interface RecordsResult {
	status: 'ok' | 'failed';
	detail: Record<string, unknown>;
}

const keyOf = (r: { scope: string; eventId: string; type: string }) =>
	`${r.scope} ${r.eventId} ${r.type}`;

export async function runWcaRecords(opts: RecordsOptions): Promise<RecordsResult> {
	const { db } = opts;
	const baseUrl = (opts.baseUrl ?? wcaBaseUrl()).replace(/\/+$/, '');
	const log = opts.log ?? (() => {});
	const startedAt = new Date();
	try {
		const events = await db.select({ id: schema.events.id }).from(schema.events);
		const records = parseRecords(
			await fetchRecords(opts.fetchImpl ?? fetch, baseUrl),
			events.map((e) => e.id)
		);
		const { changed, removed } = await db.transaction(async (tx) => {
			const stored = new Map(
				(await tx.select().from(schema.wcaRecords)).map((r) => [keyOf(r), r] as const)
			);
			const changed = records.filter((r) => stored.get(keyOf(r))?.best !== r.best).length;
			for (const r of records) stored.delete(keyOf(r));
			// Records do not normally disappear: take this for a partial answer.
			if (stored.size > 0 && !opts.force) {
				throw new Error(`records: missing ${[...stored.keys()].join(', ')}`);
			}
			for (const r of stored.values()) {
				await tx
					.delete(schema.wcaRecords)
					.where(
						and(
							eq(schema.wcaRecords.scope, r.scope),
							eq(schema.wcaRecords.eventId, r.eventId),
							eq(schema.wcaRecords.type, r.type)
						)
					);
			}
			await tx
				.insert(schema.wcaRecords)
				.values(records.map((r) => ({ ...r, updatedAt: startedAt })))
				.onConflictDoUpdate({
					target: [schema.wcaRecords.scope, schema.wcaRecords.eventId, schema.wcaRecords.type],
					set: { best: sql`excluded.best`, updatedAt: sql`excluded.updated_at` }
				});
			return { changed, removed: stored.size };
		});
		const detail = { records: records.length, changed, removed };
		await recordRun(db, RECORDS_JOB, startedAt, 'ok', detail);
		log(`${RECORDS_JOB}: ok ${JSON.stringify(detail)}`);
		return { status: 'ok', detail };
	} catch (err) {
		const detail = { error: (err as Error)?.message?.slice(0, 500) ?? String(err) };
		await recordRun(db, RECORDS_JOB, startedAt, 'failed', detail).catch(() => {});
		log(`${RECORDS_JOB}: failed ${detail.error}`);
		return { status: 'failed', detail };
	}
}

// ---------------------------------------------------------------- the page

export interface RecordHolder {
	wcaId: string;
	name: string;
	country: string;
	personUrl: string;
}

export interface RecordEntry {
	scope: RecordScope;
	result: string;
	/** Everyone who shares the record; empty while the results export is behind the records API. */
	holders: RecordHolder[];
	youtubeId: string | null;
}

export interface RecordEvent {
	id: string;
	name: string;
	single: RecordEntry[];
	average: RecordEntry[];
}

export interface RecordsPage {
	events: RecordEvent[];
	/** When the values were last checked, or the export date while there are none. */
	asOf: Date | string | null;
}

async function holdersOf(db: Db, type: ResultType, eventId?: string) {
	const rec = schema.wcaRecords;
	const r = schema.wcaRanks;
	const p = schema.wcaPersons;
	return db
		.select({
			scope: rec.scope,
			eventId: rec.eventId,
			type: rec.type,
			wcaId: p.wcaId,
			name: p.name,
			country: p.countryId
		})
		.from(rec)
		.innerJoin(
			r,
			and(
				eq(r.eventId, rec.eventId),
				eq(type === 'single' ? r.bestSingle : r.bestAverage, rec.best)
			)
		)
		.innerJoin(p, eq(p.wcaId, r.wcaId))
		.where(
			and(
				eq(rec.type, type),
				eventId ? eq(rec.eventId, eventId) : undefined,
				or(
					eq(rec.scope, 'world'),
					and(eq(rec.scope, 'asia'), eq(p.continentId, WCA_ASIA)),
					and(eq(rec.scope, 'ph'), eq(p.countryId, WCA_PH_COUNTRY))
				)
			)
		)
		.orderBy(asc(p.name), asc(p.wcaId));
}

/** All current records by event, or `only` some, with their holders and videos. */
export async function recordsPage(
	db: Db,
	only?: { event: string; type: ResultType }
): Promise<RecordsPage> {
	const rec = schema.wcaRecords;
	const v = schema.wcaRecordVideos;
	const events = await db
		.select({ id: schema.events.id, name: schema.events.name })
		.from(schema.events)
		.where(only && eq(schema.events.id, only.event))
		.orderBy(asc(schema.events.sortOrder));
	const records = await db
		.select({
			scope: rec.scope,
			eventId: rec.eventId,
			type: rec.type,
			best: rec.best,
			updatedAt: rec.updatedAt,
			youtubeId: v.youtubeId
		})
		.from(rec)
		.leftJoin(v, and(eq(v.eventId, rec.eventId), eq(v.type, rec.type), eq(v.best, rec.best)))
		.where(only && and(eq(rec.eventId, only.event), eq(rec.type, only.type)))
		.orderBy(desc(rec.updatedAt));
	const holders = new Map<string, RecordHolder[]>();
	const found = [];
	for (const type of only ? [only.type] : RESULT_TYPES) {
		found.push(...(await holdersOf(db, type, only?.event)));
	}
	for (const h of found) {
		const list = holders.get(keyOf(h)) ?? [];
		list.push({
			wcaId: h.wcaId,
			name: h.name,
			country: h.country,
			personUrl: wcaPersonUrl(h.wcaId)
		});
		holders.set(keyOf(h), list);
	}

	const entries = (eventId: string, type: ResultType): RecordEntry[] =>
		RECORD_SCOPES.flatMap((scope) => {
			const row = records.find(
				(r) => r.scope === scope && r.eventId === eventId && r.type === type
			);
			if (!row) return [];
			return {
				scope,
				result: formatWcaResult(eventId, row.best, type) ?? '',
				holders: holders.get(keyOf(row)) ?? [],
				youtubeId: row.youtubeId
			};
		});
	return {
		events: events
			.map((e) => ({ ...e, single: entries(e.id, 'single'), average: entries(e.id, 'average') }))
			.filter((e) => e.single.length > 0 || e.average.length > 0),
		asOf: records[0]?.updatedAt ?? (await latestExportDate(db))
	};
}
