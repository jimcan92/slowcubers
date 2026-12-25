import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { and, desc, eq, inArray, ne, notInArray, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { schema, type Db } from '../db/index.ts';
import { wcaBaseUrl, WCA_TIMEOUT_MS } from './oauth.ts';
import { WCA_ASIA, WCA_PH_COUNTRY, WORLD_TOP } from './official.ts';

/**
 * Imports persons and ranks from the WCA public results export (format v2.0.2, TSV): everyone from
 * the Philippines, any linked WCA ID, the world top 1,000 of each event and the best of Asia. The zip
 * is streamed to disk and read entry by entry with `unzip -p`, line by line, so memory stays low.
 */

export const JOB_NAME = 'wca-import';
export const KEEP_RUNS = 50;
const BATCH = 500;
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;

export const FILES = {
	countries: 'WCA_export_countries.tsv',
	persons: 'WCA_export_persons.tsv',
	ranksSingle: 'WCA_export_ranks_single.tsv',
	ranksAverage: 'WCA_export_ranks_average.tsv'
} as const;

const PERSON_COLUMNS = ['name', 'wca_id', 'sub_id', 'country_id'] as const;
const COUNTRY_COLUMNS = ['id', 'continent_id'] as const;
const RANK_COLUMNS = [
	'best',
	'person_id',
	'event_id',
	'world_rank',
	'continent_rank',
	'country_rank'
] as const;

export const metadataSchema = z.object({
	export_date: z.string().min(10),
	// The API documents only export_date, sql_url and tsv_url; reject a version only when one is given.
	export_version: z
		.string()
		.regex(/^v?2\./, 'unsupported export version')
		.optional(),
	export_format_version: z
		.string()
		.regex(/^v?2\./, 'unsupported export version')
		.optional(),
	tsv_url: z.url()
});
export type ExportMetadata = z.infer<typeof metadataSchema>;

export interface ImportOptions {
	db: Db;
	fetchImpl?: typeof fetch;
	workDir?: string;
	force?: boolean;
	baseUrl?: string;
	log?: (msg: string) => void;
}

export interface ImportResult {
	status: 'ok' | 'failed' | 'skipped';
	detail: Record<string, unknown>;
}

export const defaultWorkDir = () => join(homedir(), '.cache', 'slowcubers', 'wca');

// ---------------------------------------------------------------- TSV parsing

/** Splits one TSV line (the export has no quoting; a trailing CR is dropped). */
export function parseTsvLine(line: string): string[] {
	return (line.endsWith('\r') ? line.slice(0, -1) : line).split('\t');
}

/** Column positions by name; throws when a required column is missing. */
export function headerIndex<K extends string>(
	header: string[],
	required: readonly K[],
	file: string
): Record<K, number> {
	const out = {} as Record<K, number>;
	for (const col of required) {
		const i = header.indexOf(col);
		if (i < 0) throw new Error(`${file}: missing column ${col}`);
		out[col] = i;
	}
	return out;
}

/** Positive integer or null (0 / negative / blank in the export mean "no result"). */
export function toResult(value: string | undefined): number | null {
	if (!value) return null;
	const n = Number(value);
	return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Reads an entry of the zip as lines without extracting it. Splits the lines itself: the iterator of
 * node:readline throws "readline was closed" when unzip ends while the caller is still saving a batch.
 */
export async function* zipLines(zipPath: string, entry: string): AsyncGenerator<string> {
	const child = spawn('unzip', ['-p', zipPath, entry], { stdio: ['ignore', 'pipe', 'pipe'] });
	let stderr = '';
	child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-500)));
	const exit = new Promise<number>((resolve, reject) => {
		child.on('error', reject);
		child.on('close', (code) => resolve(code ?? 1));
	});
	child.stdout.setEncoding('utf8');
	let rest = '';
	let ended = false;
	try {
		for await (const chunk of child.stdout as AsyncIterable<string>) {
			const lines = (rest + chunk).split('\n');
			rest = lines.pop() ?? '';
			for (const line of lines) yield line.endsWith('\r') ? line.slice(0, -1) : line;
		}
		if (rest) yield rest.endsWith('\r') ? rest.slice(0, -1) : rest;
		ended = true;
	} finally {
		if (!ended) child.kill();
	}
	const code = await exit;
	if (code !== 0) throw new Error(`unzip ${entry} failed (${code}): ${stderr.trim()}`);
}

// ---------------------------------------------------------------- network

async function fetchMetadata(fetchImpl: typeof fetch, baseUrl: string): Promise<ExportMetadata> {
	const res = await fetchImpl(`${baseUrl}/api/v0/export/public`, {
		headers: { accept: 'application/json' },
		signal: AbortSignal.timeout(WCA_TIMEOUT_MS)
	});
	if (!res.ok) throw new Error(`export metadata: HTTP ${res.status}`);
	return metadataSchema.parse(await res.json());
}

async function download(fetchImpl: typeof fetch, url: string, file: string): Promise<number> {
	const res = await fetchImpl(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
	if (!res.ok || !res.body) throw new Error(`export download: HTTP ${res.status}`);
	let bytes = 0;
	const body = Readable.fromWeb(res.body as unknown as NodeReadableStream);
	body.on('data', (chunk: Buffer) => (bytes += chunk.length));
	await pipeline(body, createWriteStream(file));
	return bytes;
}

// ---------------------------------------------------------------- job_runs

async function lastOkExportDate(db: Db): Promise<string | null> {
	const [row] = await db
		.select({ detail: schema.jobRuns.detail })
		.from(schema.jobRuns)
		.where(and(eq(schema.jobRuns.name, JOB_NAME), eq(schema.jobRuns.status, 'ok')))
		.orderBy(desc(schema.jobRuns.startedAt), desc(schema.jobRuns.id))
		.limit(1);
	const d = row?.detail?.exportDate;
	return typeof d === 'string' ? d : null;
}

export async function recordRun(
	db: Db,
	name: string,
	startedAt: Date,
	status: 'ok' | 'failed' | 'skipped',
	detail: Record<string, unknown>
): Promise<void> {
	await db.insert(schema.jobRuns).values({ name, startedAt, status, detail });
	const keep = db
		.select({ id: schema.jobRuns.id })
		.from(schema.jobRuns)
		.where(eq(schema.jobRuns.name, name))
		.orderBy(desc(schema.jobRuns.startedAt), desc(schema.jobRuns.id))
		.limit(KEEP_RUNS);
	await db
		.delete(schema.jobRuns)
		.where(and(eq(schema.jobRuns.name, name), notInArray(schema.jobRuns.id, keep)));
}

// ---------------------------------------------------------------- import steps

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Country id -> continent id (`_Asia`). */
async function readContinents(zip: string): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	let idx: Record<(typeof COUNTRY_COLUMNS)[number], number> | null = null;
	for await (const line of zipLines(zip, FILES.countries)) {
		const cols = parseTsvLine(line);
		if (!idx) idx = headerIndex(cols, COUNTRY_COLUMNS, FILES.countries);
		else if (cols[idx.id] && cols[idx.continent_id]) out.set(cols[idx.id], cols[idx.continent_id]);
	}
	if (out.get(WCA_PH_COUNTRY) !== WCA_ASIA) {
		throw new Error(`${FILES.countries}: ${WCA_PH_COUNTRY} is not in ${WCA_ASIA}`);
	}
	return out;
}

interface Ranked {
	/** In the world top 1,000 of an event, by single or average. */
	top: Set<string>;
	/** First of any continent; the persons file tells which one. */
	continentFirst: Set<string>;
}

/** The people to keep for their rank, read before the persons file. */
async function collectRanked(zip: string, events: Set<string>): Promise<Ranked> {
	const top = new Set<string>();
	const continentFirst = new Set<string>();
	for (const file of [FILES.ranksSingle, FILES.ranksAverage]) {
		let idx: Record<(typeof RANK_COLUMNS)[number], number> | null = null;
		let found = false;
		for await (const line of zipLines(zip, file)) {
			const cols = parseTsvLine(line);
			if (!idx) {
				idx = headerIndex(cols, RANK_COLUMNS, file);
				continue;
			}
			if (!events.has(cols[idx.event_id]) || toResult(cols[idx.best]) === null) continue;
			const world = toResult(cols[idx.world_rank]);
			if (world !== null && world <= WORLD_TOP) {
				top.add(cols[idx.person_id]);
				found = true;
			}
			if (cols[idx.continent_rank] === '1') continentFirst.add(cols[idx.person_id]);
		}
		// A broken or truncated export must not wipe the ranks in the clean-up step.
		if (!found) throw new Error(`${file}: no ranked results`);
	}
	return { top, continentFirst };
}

/** `all`: every result of the person. Otherwise only the results the pages show. */
type Keep = 'all' | 'asia' | 'top';

async function importPersons(
	db: Db,
	zip: string,
	exportDate: string,
	linked: Set<string>,
	ranked: Ranked,
	continents: Map<string, string>
): Promise<{ keep: Map<string, Keep>; persons: number; ph: number }> {
	const keep = new Map<string, Keep>();
	let ph = 0;
	await db.transaction(async (tx) => {
		let idx: Record<(typeof PERSON_COLUMNS)[number], number> | null = null;
		let batch: (typeof schema.wcaPersons.$inferInsert)[] = [];
		const flush = async () => {
			if (batch.length === 0) return;
			await upsertPersons(tx, batch);
			batch = [];
		};
		for await (const line of zipLines(zip, FILES.persons)) {
			const cols = parseTsvLine(line);
			if (!idx) {
				idx = headerIndex(cols, PERSON_COLUMNS, FILES.persons);
				continue;
			}
			if (cols[idx.sub_id] !== '1') continue;
			const wcaId = cols[idx.wca_id];
			const countryId = cols[idx.country_id];
			const continentId = continents.get(countryId) ?? null;
			const wanted =
				countryId === WCA_PH_COUNTRY ||
				linked.has(wcaId) ||
				ranked.top.has(wcaId) ||
				(continentId === WCA_ASIA && ranked.continentFirst.has(wcaId));
			if (!wanted) continue;
			if (!/^[0-9]{4}[A-Z]{4}[0-9]{2}$/.test(wcaId) || keep.has(wcaId)) continue;
			const all = countryId === WCA_PH_COUNTRY || linked.has(wcaId);
			keep.set(wcaId, all ? 'all' : continentId === WCA_ASIA ? 'asia' : 'top');
			if (countryId === WCA_PH_COUNTRY) ph++;
			batch.push({
				wcaId,
				name: cols[idx.name].slice(0, 200),
				countryId,
				continentId,
				exportDate,
				missingSince: null
			});
			if (batch.length >= BATCH) await flush();
		}
		if (!idx) throw new Error(`${FILES.persons}: empty`);
		// Same guard as for the ranks; inside the transaction, so nothing is saved.
		if (ph === 0) throw new Error(`${FILES.persons}: no Philippine persons`);
		await flush();
	});
	return { keep, persons: keep.size, ph };
}

async function upsertPersons(tx: Tx, rows: (typeof schema.wcaPersons.$inferInsert)[]) {
	await tx
		.insert(schema.wcaPersons)
		.values(rows)
		.onConflictDoUpdate({
			target: schema.wcaPersons.wcaId,
			set: {
				name: sql`excluded.name`,
				countryId: sql`excluded.country_id`,
				continentId: sql`excluded.continent_id`,
				exportDate: sql`excluded.export_date`,
				missingSince: sql`null`
			}
		});
}

const ofThisExport = (col: AnyPgColumn) =>
	sql`case when ${schema.wcaRanks.exportDate} = excluded.export_date then ${col} end`;

async function importRanks(
	db: Db,
	zip: string,
	kind: 'single' | 'average',
	exportDate: string,
	keep: Map<string, Keep>,
	events: Set<string>
): Promise<number> {
	const file = kind === 'single' ? FILES.ranksSingle : FILES.ranksAverage;
	let count = 0;
	await db.transaction(async (tx) => {
		let idx: Record<(typeof RANK_COLUMNS)[number], number> | null = null;
		let batch: {
			wcaId: string;
			eventId: string;
			best: number;
			countryRank: number | null;
			worldRank: number | null;
		}[] = [];
		const flush = async () => {
			if (batch.length === 0) return;
			if (kind === 'single') {
				await tx
					.insert(schema.wcaRanks)
					.values(
						batch.map((b) => ({
							wcaId: b.wcaId,
							eventId: b.eventId,
							bestSingle: b.best,
							countryRankSingle: b.countryRank,
							worldRankSingle: b.worldRank,
							bestAverage: null,
							countryRankAverage: null,
							worldRankAverage: null,
							exportDate
						}))
					)
					.onConflictDoUpdate({
						target: [schema.wcaRanks.wcaId, schema.wcaRanks.eventId],
						set: {
							bestSingle: sql`excluded.best_single`,
							countryRankSingle: sql`excluded.country_rank_single`,
							worldRankSingle: sql`excluded.world_rank_single`,
							bestAverage: sql`null`,
							countryRankAverage: sql`null`,
							worldRankAverage: sql`null`,
							exportDate: sql`excluded.export_date`
						}
					});
			} else {
				await tx
					.insert(schema.wcaRanks)
					.values(
						batch.map((b) => ({
							wcaId: b.wcaId,
							eventId: b.eventId,
							bestAverage: b.best,
							countryRankAverage: b.countryRank,
							worldRankAverage: b.worldRank,
							exportDate
						}))
					)
					.onConflictDoUpdate({
						target: [schema.wcaRanks.wcaId, schema.wcaRanks.eventId],
						set: {
							bestAverage: sql`excluded.best_average`,
							countryRankAverage: sql`excluded.country_rank_average`,
							worldRankAverage: sql`excluded.world_rank_average`,
							// A row the singles pass did not touch still holds an older export's single.
							bestSingle: ofThisExport(schema.wcaRanks.bestSingle),
							countryRankSingle: ofThisExport(schema.wcaRanks.countryRankSingle),
							worldRankSingle: ofThisExport(schema.wcaRanks.worldRankSingle),
							exportDate: sql`excluded.export_date`
						}
					});
			}
			batch = [];
		};
		for await (const line of zipLines(zip, file)) {
			const cols = parseTsvLine(line);
			if (!idx) {
				idx = headerIndex(cols, RANK_COLUMNS, file);
				continue;
			}
			const wcaId = cols[idx.person_id];
			const eventId = cols[idx.event_id];
			const kept = keep.get(wcaId);
			if (!kept || !events.has(eventId)) continue;
			const best = toResult(cols[idx.best]);
			if (best === null) continue;
			const worldRank = toResult(cols[idx.world_rank]);
			const shown =
				kept === 'all' ||
				(worldRank !== null && worldRank <= WORLD_TOP) ||
				(kept === 'asia' && cols[idx.continent_rank] === '1');
			if (!shown) continue;
			batch.push({
				wcaId,
				eventId,
				best,
				countryRank: toResult(cols[idx.country_rank]),
				worldRank
			});
			count++;
			if (batch.length >= BATCH) await flush();
		}
		if (!idx) throw new Error(`${file}: empty`);
		await flush();
	});
	return count;
}

/** Removes data this export no longer has; linked IDs that vanished are kept and marked. */
async function cleanUp(db: Db, exportDate: string, linked: Set<string>) {
	return db.transaction(async (tx) => {
		await tx.delete(schema.wcaRanks).where(ne(schema.wcaRanks.exportDate, exportDate));
		const gone = await tx
			.select({ wcaId: schema.wcaPersons.wcaId })
			.from(schema.wcaPersons)
			.where(ne(schema.wcaPersons.exportDate, exportDate));
		const missing = gone.map((g) => g.wcaId).filter((id) => linked.has(id));
		const removed = gone.map((g) => g.wcaId).filter((id) => !linked.has(id));
		for (let i = 0; i < removed.length; i += BATCH) {
			await tx
				.delete(schema.wcaPersons)
				.where(inArray(schema.wcaPersons.wcaId, removed.slice(i, i + BATCH)));
		}
		if (missing.length > 0) {
			await tx
				.update(schema.wcaPersons)
				.set({
					missingSince: sql`coalesce(${schema.wcaPersons.missingSince}, ${exportDate}::date)`
				})
				.where(inArray(schema.wcaPersons.wcaId, missing));
		}
		return { removed: removed.length, missing: missing.length };
	});
}

// ---------------------------------------------------------------- the job

export async function runWcaImport(opts: ImportOptions): Promise<ImportResult> {
	const { db } = opts;
	const fetchImpl = opts.fetchImpl ?? fetch;
	const baseUrl = (opts.baseUrl ?? wcaBaseUrl()).replace(/\/+$/, '');
	const workDir = opts.workDir ?? defaultWorkDir();
	const log = opts.log ?? (() => {});
	const startedAt = new Date();
	let zip: string | null = null;

	try {
		const meta = await fetchMetadata(fetchImpl, baseUrl);
		const exportDate = meta.export_date.slice(0, 10);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(exportDate)) throw new Error('bad export_date');

		if (!opts.force && (await lastOkExportDate(db)) === meta.export_date) {
			const detail = { exportDate: meta.export_date, reason: 'already imported' };
			await recordRun(db, JOB_NAME, startedAt, 'skipped', detail);
			log(`wca-import: skipped (${meta.export_date} already imported)`);
			return { status: 'skipped', detail };
		}

		await mkdir(workDir, { recursive: true });
		zip = join(workDir, `wca-export-${exportDate}.tsv.zip`);
		log(`wca-import: downloading ${meta.tsv_url}`);
		const bytes = await download(fetchImpl, meta.tsv_url, zip);

		const linked = new Set(
			(
				await db
					.selectDistinct({ wcaId: schema.wcaLinks.wcaId })
					.from(schema.wcaLinks)
					.where(eq(schema.wcaLinks.status, 'active'))
			).map((r) => r.wcaId)
		);
		const events = new Set(
			(await db.select({ id: schema.events.id }).from(schema.events)).map((e) => e.id)
		);

		const continents = await readContinents(zip);
		const ranked = await collectRanked(zip, events);
		const { keep, persons, ph } = await importPersons(
			db,
			zip,
			exportDate,
			linked,
			ranked,
			continents
		);
		const ranksSingle = await importRanks(db, zip, 'single', exportDate, keep, events);
		const ranksAverage = await importRanks(db, zip, 'average', exportDate, keep, events);
		const { removed, missing } = await cleanUp(db, exportDate, linked);

		await rm(zip, { force: true });
		const detail = {
			exportDate: meta.export_date,
			exportVersion: meta.export_version ?? meta.export_format_version ?? null,
			bytes,
			persons,
			ph,
			ranksSingle,
			ranksAverage,
			removed,
			missing,
			rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
		};
		await recordRun(db, JOB_NAME, startedAt, 'ok', detail);
		log(`wca-import: ok ${JSON.stringify(detail)}`);
		return { status: 'ok', detail };
	} catch (err) {
		const detail = { error: (err as Error)?.message?.slice(0, 500) ?? String(err) };
		if (zip) await rm(zip, { force: true }).catch(() => {});
		await recordRun(db, JOB_NAME, startedAt, 'failed', detail).catch(() => {});
		log(`wca-import: failed ${detail.error}`);
		return { status: 'failed', detail };
	}
}
