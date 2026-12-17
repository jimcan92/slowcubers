/** A solve time in milliseconds; `null` means DNF. */
export type Result = number | null;

export interface Solve {
	id: string;
	event: string;
	scramble: string;
	/** Raw timer reading in ms, before penalties. */
	ms: number;
	penalty: 'none' | '+2' | 'dnf';
	at: number;
}

export function resultOf(solve: Solve): Result {
	if (solve.penalty === 'dnf') return null;
	return solve.penalty === '+2' ? solve.ms + 2000 : solve.ms;
}

function compare(a: Result, b: Result): number {
	if (a === null) return b === null ? 0 : 1;
	if (b === null) return -1;
	return a - b;
}

/**
 * WCA-style average of the last `n` results (most recent last): drop the best and
 * worst 5% (at least one each), mean the rest. More than one DNF among the trimmed
 * worst count makes the average a DNF. Returns `undefined` with too few solves.
 */
export function averageOf(results: Result[], n: number): Result | undefined {
	if (n < 3 || results.length < n) return undefined;
	const sorted = results.slice(-n).sort(compare);
	const trim = Math.max(1, Math.ceil(n * 0.05));
	const kept = sorted.slice(trim, n - trim);
	if (kept.some((r) => r === null)) return null;
	const sum = (kept as number[]).reduce((a, b) => a + b, 0);
	return Math.round(sum / kept.length);
}

export function best(results: Result[]): Result | undefined {
	if (results.length === 0) return undefined;
	return results.slice().sort(compare)[0];
}

/** Best rolling average of `n` across the whole session. */
export function bestAverage(results: Result[], n: number): Result | undefined {
	let top: Result | undefined;
	for (let end = n; end <= results.length; end++) {
		const avg = averageOf(results.slice(0, end), n);
		if (avg === undefined) continue;
		if (top === undefined || compare(avg, top) < 0) top = avg;
	}
	return top;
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
