import { isManualEvent } from './events.ts';
import type { Penalty } from './machine.ts';

/** A solve result in milliseconds (centimoves for FMC); `null` means DNF. */
export type Result = number | null;

/** Anything with a raw time and a penalty. */
export interface Timed {
	timeMs: number;
	penalty: Penalty | '+2';
}

export function resultOf(solve: Timed): Result {
	if (solve.penalty === 'dnf') return null;
	return solve.penalty === 'plus2' || solve.penalty === '+2' ? solve.timeMs + 2000 : solve.timeMs;
}

/**
 * A DNF of which no time is known: the inspection ran out, or it was entered or imported as such.
 * 1 is what the sync makes of 0, as the server takes only positive times (see sync/client.ts).
 */
export function hasNoTime(solve: Pick<Timed, 'timeMs'>): boolean {
	return solve.timeMs <= 1;
}

/** Without a time a solve can only be a DNF, and FMC counts moves, so it has no +2. */
export function canHave(
	solve: Pick<Timed, 'timeMs'> & { eventId?: string },
	penalty: Penalty
): boolean {
	if (penalty === 'dnf') return true;
	return !hasNoTime(solve) && !(penalty === 'plus2' && isManualEvent(solve.eventId ?? ''));
}

/** Old stored penalty names → current ones. */
export function normalizePenalty(p: string): Penalty {
	if (p === '+2' || p === 'plus2') return 'plus2';
	if (p === 'dnf' || p === 'DNF') return 'dnf';
	return 'none';
}

/** Sort order for results: fastest first, DNF last. */
export function compareResults(a: Result, b: Result): number {
	if (a === null) return b === null ? 0 : 1;
	if (b === null) return -1;
	return a - b;
}

/** Results trimmed from each side of an average of `n`: 5% rounded up, at least one. */
export function trimCount(n: number): number {
	return Math.max(1, Math.ceil(n * 0.05));
}

/**
 * WCA-style average of the last `n` results (most recent last): drop the best and worst
 * `trimCount(n)`, mean the rest. It is a DNF when DNFs outnumber the trimmed worst side.
 * Returns `undefined` with too few solves.
 */
export function averageOf(results: Result[], n: number): Result | undefined {
	if (n < 3 || results.length < n) return undefined;
	const sorted = results.slice(-n).sort(compareResults);
	const trim = trimCount(n);
	const kept = sorted.slice(trim, n - trim);
	if (kept.some((r) => r === null)) return null;
	const sum = (kept as number[]).reduce((a, b) => a + b, 0);
	return Math.round(sum / kept.length);
}

/** Plain mean of the last `n` results; any DNF makes it a DNF (mo3). */
export function meanOf(results: Result[], n: number): Result | undefined {
	if (n < 1 || results.length < n) return undefined;
	const last = results.slice(-n);
	if (last.some((r) => r === null)) return null;
	return Math.round((last as number[]).reduce((a, b) => a + b, 0) / n);
}

/** Mean of every non-DNF result. */
export function mean(results: Result[]): Result | undefined {
	const ok = results.filter((r): r is number => r !== null);
	if (ok.length === 0) return results.length ? null : undefined;
	return Math.round(ok.reduce((a, b) => a + b, 0) / ok.length);
}

export function best(results: Result[]): Result | undefined {
	if (results.length === 0) return undefined;
	return results.slice().sort(compareResults)[0];
}

/**
 * `averageOf` the last `n` results after every solve, in one pass: the window stays sorted,
 * so a long session costs O(solves × n) instead of re-sorting for every solve.
 */
export function rollingAverage(results: Result[], n: number): (Result | undefined)[] {
	const trim = trimCount(n);
	// DNF sorts last.
	const value = (r: Result) => (r === null ? Infinity : r);
	const window: number[] = [];
	const find = (v: number) => {
		let lo = 0;
		let hi = window.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (window[mid] < v) lo = mid + 1;
			else hi = mid;
		}
		return lo;
	};
	return results.map((r, i) => {
		if (i >= n) window.splice(find(value(results[i - n])), 1);
		window.splice(find(value(r)), 0, value(r));
		if (n < 3 || i < n - 1) return undefined;
		let sum = 0;
		for (let k = trim; k < n - trim; k++) sum += window[k];
		return sum === Infinity ? null : Math.round(sum / (n - 2 * trim));
	});
}

/** `meanOf` the last `n` results after every solve. */
export function rollingMean(results: Result[], n: number): (Result | undefined)[] {
	return results.map((_, i) =>
		i < n - 1 ? undefined : meanOf(results.slice(i - n + 1, i + 1), n)
	);
}

/** Index of the first best value; undefined when there is none. */
function bestIndex(values: (Result | undefined)[]): number | undefined {
	let at: number | undefined;
	values.forEach((v, i) => {
		if (v === undefined) return;
		if (at === undefined || compareResults(v, values[at] as Result) < 0) at = i;
	});
	return at;
}

function bestOf(values: (Result | undefined)[]): Result | undefined {
	const at = bestIndex(values);
	return at === undefined ? undefined : values[at];
}

/** Best rolling average of `n` across the whole session. */
export function bestAverage(results: Result[], n: number): Result | undefined {
	return bestOf(rollingAverage(results, n));
}

export function bestMean(results: Result[], n: number): Result | undefined {
	return bestOf(rollingMean(results, n));
}

export interface Stat {
	current: Result | undefined;
	best: Result | undefined;
}

export const STAT_KEYS = ['single', 'mo3', 'ao5', 'ao12', 'ao50', 'ao100'] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export interface SessionStats extends Record<StatKey, Stat> {
	count: number;
	dnfs: number;
	mean: Result | undefined;
	/** Index of the solve that finished each best (first time it was reached). */
	bestAt: Record<StatKey, number | undefined>;
	/** Ao5 and Ao12 after every solve. */
	series: { ao5: (Result | undefined)[]; ao12: (Result | undefined)[] };
	/** See pbHistory. */
	pbs: PbPoint[];
}

type Rolling = Record<StatKey, (Result | undefined)[]>;

function rollingStats(results: Result[]): Rolling {
	return {
		single: results,
		mo3: rollingMean(results, 3),
		ao5: rollingAverage(results, 5),
		ao12: rollingAverage(results, 12),
		ao50: rollingAverage(results, 50),
		ao100: rollingAverage(results, 100)
	};
}

export function sessionStats(results: Result[]): SessionStats {
	return summarize(results, rollingStats(results));
}

type SessionSolve = Timed & { sessionId: string; createdAt: number };

/** Where the solves of each session are in the list. */
function bySession(solves: SessionSolve[]): number[][] {
	const sessions = new Map<string, number[]>();
	solves.forEach((s, i) => {
		const at = sessions.get(s.sessionId);
		if (at) at.push(i);
		else sessions.set(s.sessionId, [i]);
	});
	return [...sessions.values()];
}

/**
 * The same for the solves of several sessions, oldest first. Every average is of one session:
 * it is the value of that session at that solve.
 */
export function eventStats(solves: SessionSolve[]): SessionStats {
	const results = solves.map(resultOf);
	const all = {} as Rolling;
	for (const key of STAT_KEYS) all[key] = Array(results.length).fill(undefined);
	for (const at of bySession(solves)) {
		const one = rollingStats(at.map((i) => results[i]));
		for (const key of STAT_KEYS) at.forEach((i, n) => (all[key][i] = one[key][n]));
	}
	return summarize(results, all);
}

function summarize(results: Result[], rolling: Rolling): SessionStats {
	const stat = {} as Record<StatKey, Stat>;
	const bestAt = {} as SessionStats['bestAt'];
	for (const key of STAT_KEYS) {
		const at = (bestAt[key] = bestIndex(rolling[key]));
		stat[key] = {
			current: rolling[key].at(-1),
			best: at === undefined ? undefined : rolling[key][at]
		};
	}
	return {
		...stat,
		count: results.length,
		dnfs: results.filter((r) => r === null).length,
		mean: mean(results),
		bestAt,
		series: { ao5: rolling.ao5, ao12: rolling.ao12 },
		pbs: pbHistory(results, rolling)
	};
}

export type PbKind = 'single' | 'ao5' | 'ao12';
export const PB_LABEL: Record<PbKind, string> = { single: 'single', ao5: 'Ao5', ao12: 'Ao12' };

export interface PbPoint {
	/** Index of the solve (0-based, oldest first) that set the record. */
	index: number;
	kind: PbKind;
	value: number;
}

/**
 * Every point where the single, Ao5 or Ao12 record improved. DNFs never set a record.
 * `series`: the averages after every solve, when already known.
 */
export function pbHistory(
	results: Result[],
	{ ao5, ao12 }: SessionStats['series'] = {
		ao5: rollingAverage(results, 5),
		ao12: rollingAverage(results, 12)
	}
): PbPoint[] {
	const points: PbPoint[] = [];
	const top: Record<PbKind, number | undefined> = {
		single: undefined,
		ao5: undefined,
		ao12: undefined
	};
	const consider = (index: number, kind: PbKind, value: Result | undefined) => {
		if (value === undefined || value === null) return;
		const prev = top[kind];
		if (prev === undefined || value < prev) {
			top[kind] = value;
			points.push({ index, kind, value });
		}
	};
	for (let i = 0; i < results.length; i++) {
		consider(i, 'single', results[i]);
		consider(i, 'ao5', ao5[i]);
		consider(i, 'ao12', ao12[i]);
	}
	return points;
}

/** A record of a session with the time it was made, to compare sessions. */
export type DatedPb = Pick<PbPoint, 'kind' | 'value'> & { at: number };

/** The records of each session by itself. The solves of a session are oldest first. */
export function recordsBySession(solves: SessionSolve[]): DatedPb[] {
	return bySession(solves).flatMap((at) =>
		pbHistory(at.map((i) => resultOf(solves[i]))).map(({ kind, value, index }) => ({
			kind,
			value,
			at: solves[at[index]].createdAt
		}))
	);
}

/**
 * Which records of a session were PBs of the whole event: no other session had one as good by then.
 * The same as `eventStats().pbs`, without going through all solves again after each new one.
 * `at`: when the solve at an index was made.
 */
export function eventPbs(
	session: PbPoint[],
	others: DatedPb[],
	at: (index: number) => number
): PbPoint[] {
	return session.filter(
		(p) => !others.some((o) => o.kind === p.kind && o.value <= p.value && o.at <= at(p.index))
	);
}

export interface Beaten {
	/** Records of the event, over all its sessions. */
	pbs: PbKind[];
	/** Records of the session only. */
	session: PbKind[];
}

/** The records that the solve at `index` took from an earlier one. The first value beats none. */
export function recordsBeaten(
	session: PbPoint[],
	others: DatedPb[],
	at: (index: number) => number,
	index: number
): Beaten {
	const setBy = (points: PbPoint[]) => points.filter((p) => p.index === index).map((p) => p.kind);
	const pbs = setBy(eventPbs(session, others, at));
	const here = (kind: PbKind) => session.some((p) => p.kind === kind && p.index < index);
	const elsewhere = (kind: PbKind) => others.some((o) => o.kind === kind && o.at <= at(index));
	return {
		pbs: pbs.filter((k) => here(k) || elsewhere(k)),
		session: setBy(session).filter((k) => !pbs.includes(k) && here(k))
	};
}

/** Whether the newest solve set this record. `pbs`: the PBs of the event, undefined until known. */
export function newestMark(
	stats: SessionStats,
	pbs: PbPoint[] | undefined,
	key: StatKey
): 'pb' | 'session' | undefined {
	const set = (points: PbPoint[]) =>
		points.some((p) => p.kind === key && p.index === stats.count - 1);
	if (!pbs || !set(stats.pbs)) return undefined;
	return set(pbs) ? 'pb' : 'session';
}

/**
 * The same for the Ao100, which has no history of records. `others`: the solves of the other
 * sessions, null when they cannot be read. `at`: when the newest solve was made.
 */
export function newestAo100Mark(
	stats: SessionStats,
	others: SessionSolve[] | null | undefined,
	at: number
): 'pb' | 'session' | undefined {
	const value = stats.ao100.best;
	if (others === undefined || value === undefined || value === null) return undefined;
	if (stats.bestAt.ao100 !== stats.count - 1) return undefined;
	if (!others) return 'session';
	const beaten = bySession(others).some((session) =>
		rollingAverage(
			session.map((i) => resultOf(others[i])),
			100
		).some((v, n) => typeof v === 'number' && v <= value && others[session[n]].createdAt <= at)
	);
	return beaten ? 'session' : 'pb';
}

export function formatResult(r: Result | undefined): string {
	if (r === undefined) return '–';
	if (r === null) return 'DNF';
	const cs = Math.floor(r / 10);
	const minutes = Math.floor(cs / 6000);
	const seconds = Math.floor((cs % 6000) / 100);
	const hundredths = String(cs % 100).padStart(2, '0');
	return minutes > 0
		? `${minutes}:${String(seconds).padStart(2, '0')}.${hundredths}`
		: `${seconds}.${hundredths}`;
}

/** FMC results are stored as centimoves: singles show whole moves, means two decimals. */
export function formatMoves(r: Result | undefined): string {
	if (r === undefined) return '–';
	if (r === null) return 'DNF';
	return r % 100 === 0 ? String(r / 100) : (r / 100).toFixed(2);
}

export function formatFor(eventId: string, r: Result | undefined): string {
	return eventId === '333fm' ? formatMoves(r) : formatResult(r);
}

/** A solve's display text with a trailing `+` for a +2. */
export function formatSolve(eventId: string, s: Timed): string {
	const text = formatFor(eventId, resultOf(s));
	return s.penalty === 'plus2' || s.penalty === '+2' ? `${text}+` : text;
}

/** Parse "12.34", "1:05.43" (ms) or, for FMC, a move count (centimoves). Null when invalid. */
export function parseTimeInput(value: string, moves = false): number | null {
	// Phone keypads have a comma where that is the decimal sign.
	const v = value.trim().replace(',', '.');
	if (moves) return /^\d{1,2}$/.test(v) && +v > 0 ? +v * 100 : null;
	const m = /^(?:(\d+):)?(\d+(?:\.\d{1,3})?)$/.exec(v);
	if (!m) return null;
	const ms = Math.round((Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000);
	return ms > 0 && ms < 24 * 3600 * 1000 ? ms : null;
}

/**
 * The same for a time typed on the timer page, where keypads may have no colon: three digits or more
 * end in the hundredths, so "1234" is 12.34 and "10543" is 1:05.43.
 */
export function parseTypedTime(value: string): number | null {
	const v = value.trim();
	if (!/^\d{3,}$/.test(v)) return parseTimeInput(v);
	return parseTimeInput(`${v.slice(0, -4) || 0}:${v.slice(-4, -2)}.${v.slice(-2)}`);
}
