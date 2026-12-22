import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/svelte';
import { formatResult, sessionStats, type Result } from '#lib/timer/stats.ts';
import TrendChart from './TrendChart.svelte';

describe('TrendChart PBs', () => {
	afterEach(cleanup);

	function marks(results: Result[], kind: string) {
		const { container } = render(TrendChart, {
			results,
			series: sessionStats(results).series,
			format: formatResult
		});
		return container.querySelectorAll(`[data-pb="${kind}"]`).length;
	}

	it('marks each single that beat all before it, never a DNF', () => {
		expect(marks([20_000, 21_000, 19_000, null, 19_000, 18_000], 'single')).toBe(3);
	});

	it('marks average records', () => {
		expect(marks([20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 10_000, 10_000], 'ao5')).toBe(2);
	});

	it('counts records from before the window: a slower solve inside it is no PB', () => {
		expect(marks([10_000, ...Array<Result>(100).fill(20_000)], 'single')).toBe(0);
	});
});
