import { and, asc, eq, isNotNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '../db/index.ts';
import { formatWcaResult, wcaPersonUrl } from './format.ts';
import { latestExportDate } from './links.ts';

export const WCA_PH_COUNTRY = 'Philippines';
/** Continent id in the WCA export and the records API. */
export const WCA_ASIA = '_Asia';
/** How far down the world ranking is imported and shown. */
export const WORLD_TOP = 1000;
export const PAGE_SIZE = 50;

export const officialQuerySchema = z.object({
	scope: z.enum(['ph', 'world']).catch('ph'),
	event: z
		.string()
		.regex(/^[a-z0-9]{3,8}$/)
		.catch('333'),
	type: z.enum(['single', 'average']).catch('single'),
	page: z.coerce.number().int().min(1).max(10_000).catch(1)
});
export type OfficialQuery = z.infer<typeof officialQuerySchema>;

export function parseOfficialQuery(params: URLSearchParams): OfficialQuery {
	return officialQuerySchema.parse({
		scope: params.get('scope') ?? undefined,
		event: params.get('event') ?? undefined,
		type: params.get('type') ?? undefined,
		page: params.get('page') ?? undefined
	});
}

export interface OfficialRow {
	rank: number;
	wcaId: string;
	name: string;
	country: string;
	result: string;
	personUrl: string;
	handle: string | null;
}

export interface OfficialPage {
	query: OfficialQuery;
	events: { id: string; name: string }[];
	rows: OfficialRow[];
	total: number;
	pages: number;
	exportDate: string | null;
}

/** One page of the Philippine ranking or the world top 1,000 for an event (from the WCA export). */
export async function officialRanking(db: Db, query: OfficialQuery): Promise<OfficialPage> {
	const events = await db
		.select({ id: schema.events.id, name: schema.events.name })
		.from(schema.events)
		.orderBy(asc(schema.events.sortOrder));
	const q = events.some((e) => e.id === query.event) ? query : { ...query, event: '333' };

	const r = schema.wcaRanks;
	const world = q.scope === 'world';
	const rankCol =
		q.type === 'single'
			? world
				? r.worldRankSingle
				: r.countryRankSingle
			: world
				? r.worldRankAverage
				: r.countryRankAverage;
	const bestCol = q.type === 'single' ? r.bestSingle : r.bestAverage;
	const where = and(
		eq(r.eventId, q.event),
		isNotNull(rankCol),
		isNotNull(bestCol),
		world ? lte(rankCol, WORLD_TOP) : eq(schema.wcaPersons.countryId, WCA_PH_COUNTRY)
	);

	const total = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(r)
		.innerJoin(schema.wcaPersons, eq(schema.wcaPersons.wcaId, r.wcaId))
		.where(where)
		.then((rows) => Number(rows[0]?.n ?? 0));
	const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(q.page, pages);

	const rows = await db
		.select({
			rank: rankCol,
			best: bestCol,
			wcaId: r.wcaId,
			name: schema.wcaPersons.name,
			country: schema.wcaPersons.countryId,
			handle: schema.profiles.handle
		})
		.from(r)
		.innerJoin(schema.wcaPersons, eq(schema.wcaPersons.wcaId, r.wcaId))
		.leftJoin(
			schema.wcaLinks,
			and(eq(schema.wcaLinks.wcaId, r.wcaId), eq(schema.wcaLinks.status, 'active'))
		)
		.leftJoin(
			schema.profiles,
			and(
				eq(schema.profiles.userId, schema.wcaLinks.userId),
				eq(schema.profiles.hideWcaId, false),
				sql`${schema.profiles.status} in ('active', 'limited')`
			)
		)
		.where(where)
		.orderBy(asc(rankCol), asc(r.wcaId))
		.limit(PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE);

	return {
		query: { ...q, page },
		events,
		rows: rows.map((row) => ({
			rank: row.rank!,
			wcaId: row.wcaId,
			name: row.name,
			country: row.country,
			result: formatWcaResult(q.event, row.best, q.type) ?? '',
			personUrl: wcaPersonUrl(row.wcaId),
			handle: row.handle ?? null
		})),
		total,
		pages,
		exportDate: await latestExportDate(db)
	};
}
