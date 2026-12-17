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

/** Old stored penalty names → current ones. */
export function normalizePenalty(p: string): Penalty {
	if (p === '+2' || p === 'plus2') return 'plus2';
	if (p === 'dnf' || p === 'DNF') return 'dnf';
	return 'none';
}

function compare(a: Result, b: Result): number {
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
	const sorted = results.slice(-n).sort(compare);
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
	return results.slice().sort(compare)[0];
}

type Window = (results: Result[], n: number) => Result | undefined;

function rolling(results: Result[], n: number, fn: Window): (Result | undefined)[] {
	const out: (Result | undefined)[] = [];
	for (let end = 1; end <= results.length; end++) out.push(fn(results.slice(0, end), n));
	return out;
}

function bestOf(values: (Result | undefined)[]): Result | undefined {
	let top: Result | undefined;
	for (const v of values) {
		if (v === undefined) continue;
		if (top === undefined || compare(v, top) < 0) top = v;
	}
	return top;
}

/** Best rolling average of `n` across the whole session. */
export function bestAverage(results: Result[], n: number): Result | undefined {
	return bestOf(rolling(results, n, averageOf));
}

export function bestMean(results: Result[], n: number): Result | undefined {
	return bestOf(rolling(results, n, meanOf));
}

export interface Stat {
	current: Result | undefined;
	best: Result | undefined;
}

export interface SessionStats {
	count: number;
	dnfs: number;
	single: Stat;
	mo3: Stat;
	ao5: Stat;
	ao12: Stat;
	ao50: Stat;
	ao100: Stat;
	mean: Result | undefined;
}

export function sessionStats(results: Result[]): SessionStats {
	const avg = (n: number): Stat => ({
		current: averageOf(results, n),
		best: bestAverage(results, n)
	});
	return {
		count: results.length,
		dnfs: results.filter((r) => r === null).length,
		single: { current: results.at(-1), best: best(results) },
		mo3: { current: meanOf(results, 3), best: bestMean(results, 3) },
		ao5: avg(5),
		ao12: avg(12),
		ao50: avg(50),
		ao100: avg(100),
		mean: mean(results)
	};
}

export type PbKind = 'single' | 'ao5' | 'ao12';

export interface PbPoint {
	/** Index of the solve (0-based, oldest first) that set the record. */
	index: number;
	kind: PbKind;
	value: number;
}

/** Every point where the single, Ao5 or Ao12 record improved. DNFs never set a record. */
export function pbHistory(results: Result[]): PbPoint[] {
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
		const upTo = results.slice(0, i + 1);
		consider(i, 'single', results[i]);
		consider(i, 'ao5', averageOf(upTo, 5));
		consider(i, 'ao12', averageOf(upTo, 12));
	}
	return points;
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
	const v = value.trim();
	if (moves) return /^\d{1,2}$/.test(v) && +v > 0 ? +v * 100 : null;
	const m = /^(?:(\d+):)?(\d+(?:\.\d{1,3})?)$/.exec(v);
	if (!m) return null;
	const ms = Math.round((Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000);
	return ms > 0 && ms < 24 * 3600 * 1000 ? ms : null;
}
