import { describe, expect, it } from 'vitest';
import { averageText, markTrimmed, solveText } from './share.ts';

const solve = (timeMs: number, scramble = 'R U', penalty: 'none' | 'plus2' | 'dnf' = 'none') => ({
	timeMs,
	scramble,
	penalty
});

describe('share text', () => {
	it('copies one solve with its scramble', () => {
		expect(solveText('333', solve(12_340, "R U R'"))).toBe("3x3: 12.34\n\nR U R'\n\nSlowCubers");
	});

	it('copies an average with the best and worst in brackets', () => {
		const five = [
			solve(10_000, 'A'),
			solve(12_000, 'B'),
			solve(11_000, 'C', 'dnf'),
			solve(9_000, 'D', 'plus2'),
			solve(9_500, 'E')
		];
		expect(averageText('333', 'Ao5', five)).toBe(
			[
				'3x3 Ao5: 11.00',
				'',
				'1. 10.00   A',
				'2. 12.00   B',
				'3. (DNF)   C',
				'4. 11.00+   D',
				'5. (9.50)   E',
				'',
				'SlowCubers'
			].join('\n')
		);
	});

	it('brackets 5% on each side, and nothing for a mean of 3', () => {
		const hundred = Array.from({ length: 100 }, (_, i) => solve(10_000 + i * 10));
		expect(markTrimmed(hundred, 'Ao100').filter(Boolean)).toHaveLength(10);
		expect(markTrimmed(hundred.slice(0, 3), 'Mo3')).toEqual([false, false, false]);
	});

	it('keeps a multi-line scramble on one line', () => {
		expect(averageText('minx', 'Mo3', [solve(1000, 'R++\nU'), solve(1000), solve(1000)])).toContain(
			'1. 1.00   R++ U'
		);
	});
});
