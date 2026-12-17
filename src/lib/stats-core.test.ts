import { describe, expect, it } from 'vitest';
import {
	DNF,
	averageOf,
	bestSingle,
	currentAverage,
	effectiveTime,
	formatTime,
	pbProgression,
	trimCount
} from './stats-core.ts';

describe('effectiveTime', () => {
	it('applies penalties', () => {
		expect(effectiveTime({ timeMs: 10_000, penalty: 'none' })).toBe(10_000);
		expect(effectiveTime({ timeMs: 10_000, penalty: 'plus2' })).toBe(12_000);
		expect(effectiveTime({ timeMs: 10_000, penalty: 'dnf' })).toBe(DNF);
	});
});

describe('trimCount', () => {
	it('drops 5% each side with a minimum of 1', () => {
		expect(trimCount(5)).toBe(1);
		expect(trimCount(12)).toBe(1);
		expect(trimCount(50)).toBe(3);
		expect(trimCount(100)).toBe(5);
	});
});

describe('averageOf', () => {
	it('ao5 drops best and worst', () => {
		expect(averageOf([10_000, 12_000, 11_000, 30_000, 9_000])).toBe(11_000);
	});

	it('one DNF in an ao5 is the dropped worst', () => {
		expect(averageOf([10_000, 12_000, 11_000, DNF, 9_000])).toBe(11_000);
	});

	it('two DNFs in an ao5 make a DNF average', () => {
		expect(averageOf([10_000, DNF, 11_000, DNF, 9_000])).toBe(DNF);
	});

	it('ao12 drops one each side', () => {
		const times = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 100].map((t) => t * 1000);
		expect(averageOf(times)).toBe(6500);
	});

	it('ao12 with two DNFs is DNF', () => {
		const times = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, DNF, DNF].map((t) => t * 1000);
		expect(averageOf(times)).toBe(DNF);
	});

	it('ao50 tolerates three DNFs but not four', () => {
		const base = Array.from({ length: 50 }, (_, i) => 10_000 + i);
		expect(averageOf([...base.slice(3), DNF, DNF, DNF])).not.toBe(DNF);
		expect(averageOf([...base.slice(4), DNF, DNF, DNF, DNF])).toBe(DNF);
	});

	it('rounds to whole ms and needs 3 times', () => {
		expect(averageOf([1000, 1001, 1002, 1003, 1004])).toBe(1002);
		expect(averageOf([1000, 2000])).toBeNull();
	});
});

describe('bestSingle / currentAverage', () => {
	it('ignores DNFs', () => {
		expect(bestSingle([DNF, 12_000, 9_000])).toBe(9_000);
		expect(bestSingle([DNF])).toBeNull();
		expect(bestSingle([])).toBeNull();
	});

	it('uses the last n', () => {
		expect(
			currentAverage(
				[1, 2, 3, 4, 5, 6].map((t) => t * 1000),
				5
			)
		).toBe(4000);
		expect(currentAverage([1000, 2000], 5)).toBeNull();
	});
});

describe('pbProgression', () => {
	it('lists each improving single', () => {
		const steps = pbProgression([12_000, 11_000, 13_000, DNF, 10_000], 1);
		expect(steps.map((s) => s.valueMs)).toEqual([12_000, 11_000, 10_000]);
		expect(steps.at(-1)).toEqual({ valueMs: 10_000, indexes: [4], at: 4 });
	});

	it('tracks rolling ao5 and skips DNF averages', () => {
		const times = [10_000, 11_000, 12_000, 13_000, 14_000, DNF, DNF, 9_000];
		const steps = pbProgression(times, 5);
		expect(steps).toEqual([{ valueMs: 12_000, indexes: [0, 1, 2, 3, 4], at: 4 }]);
	});

	it('is empty when there are too few solves', () => {
		expect(pbProgression([1000, 2000], 5)).toEqual([]);
	});
});

describe('formatTime', () => {
	it('formats like the WCA', () => {
		expect(formatTime(9_999)).toBe('9.99');
		expect(formatTime(62_345)).toBe('1:02.34');
		expect(formatTime(3_600_000)).toBe('1:00:00.00');
		expect(formatTime(DNF)).toBe('DNF');
		expect(formatTime(null)).toBe('-');
	});
});
