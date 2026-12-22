import { describe, expect, it } from 'vitest';
import {
	averageOf,
	meanOf,
	pbHistory,
	rollingAverage,
	rollingMean,
	sessionStats,
	type Result
} from './stats.ts';

function random(n: number, dnfRate = 0.1): Result[] {
	let seed = 42;
	const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	return Array.from({ length: n }, () =>
		next() < dnfRate ? null : 8000 + Math.floor(next() * 40) * 100
	);
}

describe('rolling statistics', () => {
	it('rollingAverage matches averageOf at every solve, with ties and DNFs', () => {
		const r = random(250);
		for (const n of [5, 12, 50, 100]) {
			expect(rollingAverage(r, n)).toEqual(r.map((_, i) => averageOf(r.slice(0, i + 1), n)));
		}
	});

	it('rollingMean matches meanOf at every solve', () => {
		const r = random(100);
		expect(rollingMean(r, 3)).toEqual(r.map((_, i) => meanOf(r.slice(0, i + 1), 3)));
	});

	it('says which solve finished each best', () => {
		const s = sessionStats([20_000, 20_000, 10_000, 10_000, 10_000, 10_000, 10_000, 30_000]);
		expect(s.bestAt.single).toBe(2);
		expect(s.ao5.best).toBe(10_000);
		expect(s.bestAt.ao5).toBe(5);
		expect(s.bestAt.ao12).toBeUndefined();
		expect(s.series.ao5).toHaveLength(8);
	});

	it('handles 10,000 solves quickly', () => {
		const r = random(10_000);
		const start = performance.now();
		sessionStats(r);
		pbHistory(r);
		expect(performance.now() - start).toBeLessThan(250);
	});
});
