import { describe, expect, it } from 'vitest';
import { averageOf, best, bestAverage, formatResult } from './stats.ts';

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
