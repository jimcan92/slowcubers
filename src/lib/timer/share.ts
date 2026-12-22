import { eventLabel } from './events.ts';
import type { Penalty } from './machine.ts';
import {
	averageOf,
	compareResults,
	formatFor,
	formatSolve,
	meanOf,
	resultOf,
	trimCount
} from './stats.ts';

export interface Shareable {
	timeMs: number;
	penalty: Penalty;
	scramble: string;
}

/** `Mo3`, `Ao5`, `Ao12`… */
export type AverageKind = `${'Mo' | 'Ao'}${number}`;

const oneLine = (scramble: string) => scramble.replace(/\s+/g, ' ').trim();

export function averageValue(kind: AverageKind, solves: Shareable[]) {
	const results = solves.map(resultOf);
	return kind.startsWith('Mo') ? meanOf(results, solves.length) : averageOf(results, solves.length);
}

/** Which solves an average drops: the best and worst 5%, at least one each. Means drop none. */
export function markTrimmed(solves: Shareable[], kind: AverageKind): boolean[] {
	const out = solves.map(() => false);
	if (kind.startsWith('Mo')) return out;
	const order = solves
		.map((s, i) => ({ r: resultOf(s), i }))
		.sort((a, b) => compareResults(a.r, b.r) || a.i - b.i);
	const trim = trimCount(solves.length);
	for (const { i } of [...order.slice(0, trim), ...order.slice(-trim)]) out[i] = true;
	return out;
}

export function solveText(eventId: string, s: Shareable): string {
	return `${eventLabel(eventId)}: ${formatSolve(eventId, s)}\n\n${s.scramble.trim()}\n\nSlowCubers`;
}

/** Plain text for a post or chat: result, then every solve with its scramble. */
export function averageText(eventId: string, kind: AverageKind, solves: Shareable[]): string {
	const trimmed = markTrimmed(solves, kind);
	const rows = solves.map((s, i) => {
		const time = formatSolve(eventId, s);
		return `${i + 1}. ${trimmed[i] ? `(${time})` : time}   ${oneLine(s.scramble)}`.trimEnd();
	});
	const value = formatFor(eventId, averageValue(kind, solves));
	return [`${eventLabel(eventId)} ${kind}: ${value}`, '', ...rows, '', 'SlowCubers'].join('\n');
}
