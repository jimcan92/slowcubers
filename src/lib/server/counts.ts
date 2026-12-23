import { count, gte, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { manilaDay, METRICS, SOURCES, type Metric } from '#lib/counts.ts';
import { schema, type Db } from './db/index.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export const countBody = z.strictObject({
	/** What the device did today for the first time. */
	events: z.array(z.enum(METRICS)).min(1).max(METRICS.length)
});

export async function addCounts(db: Db, events: Metric[], now = Date.now()): Promise<void> {
	const day = manilaDay(now);
	const t = schema.dailyCounts;
	// Always in the same order, so two of these at once cannot wait for each other.
	const rows = [...new Set(events)].sort().map((metric) => ({ day, metric, count: 1 }));
	await db
		.insert(t)
		.values(rows)
		.onConflictDoUpdate({ target: [t.day, t.metric], set: { count: sql`${t.count} + 1` } });
}

export const PERIODS = [
	{ id: 'today', days: 1 },
	{ id: 'week', days: 7 },
	{ id: 'month', days: 30 }
] as const;

export type Period = (typeof PERIODS)[number]['id'];
/** The period up to today, and the one of the same length before it. */
export type Pair = { now: number; before: number };
export type ByPeriod = Record<Period, Pair>;

const CHART_DAYS = 30;

const byPeriod = (pair: (days: number, id: Period) => Pair) =>
	Object.fromEntries(PERIODS.map((p) => [p.id, pair(p.days, p.id)])) as ByPeriod;

/** Totals only: nothing here may name or list a member. */
export async function usage(db: Db, now = new Date()) {
	const [devices, accounts, synced] = await Promise.all([
		deviceCounts(db, now),
		accountCounts(db, now),
		syncCounts(db, now)
	]);
	return { ...devices, accounts, synced };
}

async function deviceCounts(db: Db, now: Date) {
	const t = schema.dailyCounts;
	const dayBefore = (n: number) => manilaDay(now.getTime() - n * DAY_MS);
	const rows = await db
		.select()
		.from(t)
		.where(gte(t.day, dayBefore(2 * CHART_DAYS - 1)));
	const counts = new Map(rows.map((r) => [`${r.day} ${r.metric}`, r.count]));
	const on = (daysAgo: number, metric: Metric) =>
		counts.get(`${dayBefore(daysAgo)} ${metric}`) ?? 0;
	const sum = (from: number, days: number, metric: Metric) => {
		let n = 0;
		for (let i = from; i < from + days; i++) n += on(i, metric);
		return n;
	};
	const totals = (metric: Metric) =>
		byPeriod((days) => ({ now: sum(0, days, metric), before: sum(days, days, metric) }));

	return {
		devices: {
			open: totals('open'),
			new: totals('new'),
			solve: totals('solve'),
			installed: totals('installed')
		},
		sources: SOURCES.map((s) => ({ ...s, counts: totals(`from:${s.id}`) })),
		/** Oldest first, today last. */
		days: Array.from({ length: CHART_DAYS }, (_, i) => {
			const ago = CHART_DAYS - 1 - i;
			return {
				day: dayBefore(ago),
				open: on(ago, 'open'),
				new: on(ago, 'new'),
				solve: on(ago, 'solve'),
				installed: on(ago, 'installed')
			};
		})
	};
}

type Column = `${Period}_${keyof Pair}`;

/** One column for each period and for the one before it, given its condition: whole Manila days. */
function columns<T>(time: AnyPgColumn, now: Date, make: (where: SQL, column: Column) => T) {
	const start = daysBefore(now);
	return Object.fromEntries(
		PERIODS.flatMap(({ id, days }) => [
			[`${id}_now`, make(sql`${time} >= ${start(days - 1)}`, `${id}_now`)],
			[
				`${id}_before`,
				make(
					sql`${time} >= ${start(2 * days - 1)} and ${time} < ${start(days - 1)}`,
					`${id}_before`
				)
			]
		])
	) as Record<Column, T>;
}

const pairs = (row: Record<Column, number>) =>
	byPeriod((_, id) => ({ now: row[`${id}_now`], before: row[`${id}_before`] }));

/** When the day in Manila so many days ago began. As text: postgres.js takes no Date in raw SQL. */
function daysBefore(now: Date) {
	const today = Date.parse(`${manilaDay(now.getTime())}T00:00:00+08:00`);
	return (days: number) => sql`${new Date(today - days * DAY_MS).toISOString()}::timestamptz`;
}

/** Reads every account, one small row each. */
async function accountCounts(db: Db, now: Date) {
	const { user } = schema;
	const [{ total, created }] = await db
		.select({
			total: count(),
			created: columns(
				user.createdAt,
				now,
				(where) => sql<number>`(count(*) filter (where ${where}))::int`
			)
		})
		.from(user);
	return { total, created: pairs(created) };
}

/**
 * Per member first: `count(distinct user_id)` would sort all solves of 60 days. Those are found
 * with solves_synced_brin.
 */
async function syncCounts(db: Db, now: Date) {
	const { solves } = schema;
	const own = db
		.select(
			columns(solves.syncedAt, now, (where, column) =>
				sql<number>`count(*) filter (where ${where})`.as(column)
			)
		)
		.from(solves)
		.where(sql`${solves.syncedAt} >= ${daysBefore(now)(2 * CHART_DAYS - 1)}`)
		.groupBy(solves.userId)
		.as('own');
	const total = (make: (column: Column) => SQL<number>) =>
		columns(solves.syncedAt, now, (_, column) => make(column));
	const [row] = await db
		.select({
			members: total((c) => sql`(count(*) filter (where ${own[c]} > 0))::int`),
			solves: total((c) => sql`coalesce(sum(${own[c]}), 0)::int`)
		})
		.from(own);
	return { members: pairs(row.members), solves: pairs(row.solves) };
}
