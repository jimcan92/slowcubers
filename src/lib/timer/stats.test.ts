import { describe, expect, it } from 'vitest';
import {
	averageOf,
	best,
	bestAverage,
	bestMean,
	formatFor,
	formatMoves,
	formatResult,
	formatSolve,
	mean,
	meanOf,
	normalizePenalty,
	parseTimeInput,
	parseTypedTime,
	pbHistory,
	resultOf,
	sessionStats,
	trimCount
} from './stats.ts';

describe('stats', () => {
	it('ao5 drops best and worst', () => {
		expect(averageOf([10000, 12000, 11000, 9000, 20000], 5)).toBe(11000);
	});

	it('ao5 survives one DNF but not two', () => {
		expect(averageOf([10000, null, 11000, 9000, 12000], 5)).toBe(11000);
		expect(averageOf([10000, null, 11000, null, 12000], 5)).toBeNull();
	});

	it('ao5 needs five solves and uses the latest five', () => {
		expect(averageOf([10000, 11000], 5)).toBeUndefined();
		expect(averageOf([99999, 10000, 10000, 10000, 10000, 10000], 5)).toBe(10000);
	});

	it('ao12 trims one each side', () => {
		const r = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((s) => s * 1000);
		expect(averageOf(r, 12)).toBe(6500);
	});

	it('best and best average', () => {
		expect(best([12000, null, 9000])).toBe(9000);
		expect(best([null])).toBeNull();
		expect(bestAverage([20000, 20000, 20000, 10000, 10000, 10000, 10000], 5)).toBe(10000);
	});

	it('formatting', () => {
		expect(formatResult(9876)).toBe('9.87');
		expect(formatResult(65432)).toBe('1:05.43');
		expect(formatResult(null)).toBe('DNF');
		expect(formatResult(undefined)).toBe('–');
	});
});

describe('stats (P1)', () => {
	const s = (n: number) => n * 1000;

	it('resultOf handles new and old penalty names', () => {
		expect(resultOf({ timeMs: 1000, penalty: 'plus2' })).toBe(3000);
		expect(resultOf({ timeMs: 1000, penalty: '+2' })).toBe(3000);
		expect(resultOf({ timeMs: 1000, penalty: 'dnf' })).toBeNull();
		expect(resultOf({ timeMs: 1000, penalty: 'none' })).toBe(1000);
		expect(normalizePenalty('+2')).toBe('plus2');
		expect(normalizePenalty('DNF')).toBe('dnf');
		expect(normalizePenalty('whatever')).toBe('none');
	});

	it('mo3 is a plain mean and any DNF makes it DNF', () => {
		expect(meanOf([s(1), s(2), s(3)], 3)).toBe(s(2));
		expect(meanOf([s(1), null, s(3)], 3)).toBeNull();
		expect(meanOf([s(1)], 3)).toBeUndefined();
		expect(meanOf([s(1)], 0)).toBeUndefined();
		expect(bestMean([s(9), s(9), s(9), s(1), s(2), s(3)], 3)).toBe(s(2));
	});

	it('trim counts: 5% each side, rounded up, minimum 1', () => {
		expect(trimCount(5)).toBe(1);
		expect(trimCount(12)).toBe(1);
		expect(trimCount(50)).toBe(3);
		expect(trimCount(100)).toBe(5);
	});

	it('ao50 drops 3 each side', () => {
		const r = Array.from({ length: 50 }, (_, i) => s(i + 1));
		// keep 4..47 → mean 25.5
		expect(averageOf(r, 50)).toBe(25_500);
		const withDnfs = [...r.slice(0, 47), null, null, null];
		expect(averageOf(withDnfs, 50)).not.toBeNull();
		expect(averageOf([...r.slice(0, 46), null, null, null, null], 50)).toBeNull();
	});

	it('ao100 drops 5 each side; DNF only when DNFs exceed the worst-side trim', () => {
		const r = Array.from({ length: 100 }, (_, i) => s(i + 1));
		expect(averageOf(r, 100)).toBe(50_500);
		const five = [...r.slice(0, 95), null, null, null, null, null];
		expect(averageOf(five, 100)).toBe(50_500);
		const six = [...r.slice(0, 94), null, null, null, null, null, null];
		expect(averageOf(six, 100)).toBeNull();
	});

	it('ao5 with exactly one DNF counts it as the dropped worst', () => {
		expect(averageOf([s(10), s(11), s(12), s(13), null], 5)).toBe(s(12));
	});

	it('mean ignores DNFs', () => {
		expect(mean([s(1), null, s(3)])).toBe(s(2));
		expect(mean([null])).toBeNull();
		expect(mean([])).toBeUndefined();
	});

	it('sessionStats collects everything', () => {
		const r = [s(10), s(12), null, s(8), s(11), s(9)];
		const st = sessionStats(r);
		expect(st.count).toBe(6);
		expect(st.dnfs).toBe(1);
		expect(st.single).toEqual({ current: s(9), best: s(8) });
		expect(st.mo3.current).toBe(Math.round((s(8) + s(11) + s(9)) / 3));
		expect(st.ao5.current).toBe(Math.round((s(9) + s(11) + s(12)) / 3));
		expect(st.ao12.current).toBeUndefined();
		expect(st.ao50.best).toBeUndefined();
		expect(st.ao100.current).toBeUndefined();
		expect(st.mean).toBe(s(10));
	});

	it('pbHistory lists each improvement of single, ao5 and ao12', () => {
		const r = [s(10), s(12), s(9), null, s(11), s(9.5), s(8), s(13), s(14), s(15), s(16), s(7)];
		const pts = pbHistory(r);
		expect(pts.filter((p) => p.kind === 'single')).toEqual([
			{ index: 0, kind: 'single', value: s(10) },
			{ index: 2, kind: 'single', value: s(9) },
			{ index: 6, kind: 'single', value: s(8) },
			{ index: 11, kind: 'single', value: s(7) }
		]);
		const ao5 = pts.filter((p) => p.kind === 'ao5');
		expect(ao5[0]).toEqual({ index: 4, kind: 'ao5', value: 11_000 });
		for (let i = 1; i < ao5.length; i++) expect(ao5[i].value).toBeLessThan(ao5[i - 1].value);
		expect(pts.filter((p) => p.kind === 'ao12')).toHaveLength(1);
		expect(pbHistory([null, null])).toEqual([]);
	});

	it('formats FMC move counts and solves', () => {
		expect(formatMoves(2800)).toBe('28');
		expect(formatMoves(2833)).toBe('28.33');
		expect(formatMoves(null)).toBe('DNF');
		expect(formatMoves(undefined)).toBe('–');
		expect(formatFor('333fm', 3000)).toBe('30');
		expect(formatFor('333', 3000)).toBe('3.00');
		expect(formatSolve('333', { timeMs: 1000, penalty: 'plus2' })).toBe('3.00+');
		expect(formatSolve('333', { timeMs: 1000, penalty: 'dnf' })).toBe('DNF');
	});

	it('parses typed times and move counts', () => {
		expect(parseTimeInput('12.34')).toBe(12_340);
		expect(parseTimeInput(' 1:05.43 ')).toBe(65_430);
		expect(parseTimeInput('9')).toBe(9000);
		expect(parseTimeInput('abc')).toBeNull();
		expect(parseTimeInput('0')).toBeNull();
		expect(parseTimeInput('28', true)).toBe(2800);
		expect(parseTimeInput('0', true)).toBeNull();
		expect(parseTimeInput('28.5', true)).toBeNull();
	});
});

describe('parseTypedTime', () => {
	it.each([
		['12.34', 12_340],
		['12,34', 12_340],
		[' 1:05.43 ', 65_430],
		['1:05,43', 65_430],
		['9', 9000],
		['12', 12_000],
		['123', 1230],
		['054', 540],
		['1234', 12_340],
		['7543', 75_430],
		['10543', 65_430],
		['110543', 665_430]
	])('reads %j', (text, ms) => {
		expect(parseTypedTime(text)).toBe(ms);
	});

	it.each(['', ' ', '0', '000', 'abc', '12.', '1.2.3', '1,2,3', '-5', '99999999999'])(
		'refuses %j',
		(text) => expect(parseTypedTime(text)).toBeNull()
	);

	it('leaves whole numbers as seconds where solves are edited', () => {
		expect(parseTimeInput('100')).toBe(100_000);
		expect(parseTimeInput('12,34')).toBe(12_340);
		expect(parseTimeInput('28,5', true)).toBeNull();
	});
});
