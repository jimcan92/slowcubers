/**
 * Pure WCA statistics shared by the server (PB recompute) and, later, the client.
 * Times are milliseconds; a DNF is `Infinity`.
 */

export type Penalty = 'none' | 'plus2' | 'dnf';

export interface TimedSolve {
	timeMs: number;
	penalty: Penalty;
}

export const DNF = Number.POSITIVE_INFINITY;

export function effectiveTime(s: TimedSolve): number {
	if (s.penalty === 'dnf') return DNF;
	return s.penalty === 'plus2' ? s.timeMs + 2000 : s.timeMs;
}

/** How many results the WCA drops from each side of an average of `n` (5% each side, min 1). */
export function trimCount(n: number): number {
	return Math.max(1, Math.ceil(n * 0.05));
}

/**
 * WCA-style trimmed average of `times` (all of the window). Returns `DNF` when there are more
 * DNFs than results trimmed from the worst side, and `null` when there are fewer than 3 times.
 */
export function averageOf(times: readonly number[]): number | null {
	const n = times.length;
	if (n < 3) return null;
	const trim = trimCount(n);
	const dnfs = times.filter((t) => t === DNF).length;
	if (dnfs > trim) return DNF;
	const kept = [...times].sort((a, b) => a - b).slice(trim, n - trim);
	return Math.round(kept.reduce((sum, t) => sum + t, 0) / kept.length);
}

/** Best single (ignoring DNFs), or `null` when every solve is a DNF or there are none. */
export function bestSingle(times: readonly number[]): number | null {
	let best = DNF;
	for (const t of times) if (t < best) best = t;
	return best === DNF ? null : best;
}

/** Average of the last `n` of `times`, or `null` when there are fewer than `n`. */
export function currentAverage(times: readonly number[], n: number): number | null {
	if (times.length < n) return null;
	return averageOf(times.slice(-n));
}

export interface PbStep {
	valueMs: number;
	/** Indexes into the input of the solves that make up this result. */
	indexes: number[];
	/** Index of the solve that set this PB (the last one of the window). */
	at: number;
}

/**
 * PB progression in chronological order: every time a single (window 1) or an average of `window`
 * beats the previous best. DNF results never count.
 */
export function pbProgression(times: readonly number[], window: number): PbStep[] {
	const steps: PbStep[] = [];
	let best = DNF;
	for (let end = window - 1; end < times.length; end++) {
		const start = end - window + 1;
		const value = window === 1 ? times[end] : averageOf(times.slice(start, end + 1));
		if (value === null || value === DNF || !(value < best)) continue;
		best = value;
		const indexes = Array.from({ length: window }, (_, i) => start + i);
		steps.push({ valueMs: value, indexes, at: end });
	}
	return steps;
}

/** `12.34`, `1:02.34`, `1:00:00.00` or `DNF` (centiseconds, truncated like the WCA). */
export function formatTime(ms: number | null): string {
	if (ms === null) return '-';
	if (ms === DNF) return 'DNF';
	const cs = Math.floor(ms / 10);
	const h = Math.floor(cs / 360_000);
	const m = Math.floor((cs % 360_000) / 6000);
	const s = Math.floor((cs % 6000) / 100);
	const frac = String(cs % 100).padStart(2, '0');
	if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${frac}`;
	if (m) return `${m}:${String(s).padStart(2, '0')}.${frac}`;
	return `${s}.${frac}`;
}
