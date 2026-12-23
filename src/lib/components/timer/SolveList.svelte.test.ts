import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import type { StoredSolve } from '#lib/timer/db.ts';
import { resultOf, sessionStats, type PbPoint } from '#lib/timer/stats.ts';
import SolveList from './SolveList.svelte';

describe('SolveList PBs', () => {
	afterEach(cleanup);

	/** Seconds, or null for a DNF. Oldest first. */
	function setup(times: (number | null)[], pbs?: PbPoint[] | 'unknown') {
		const solves = times.map((t, i) => ({
			clientId: String(i),
			timeMs: (t ?? 0) * 1000,
			penalty: t === null ? 'dnf' : 'none'
		})) as StoredSolve[];
		const stats = sessionStats(solves.map(resultOf));
		render(SolveList, {
			solves,
			stats,
			// By default the only session of the event.
			pbs: pbs === 'unknown' ? undefined : (pbs ?? stats.pbs),
			eventId: '333',
			onpick: () => {}
		});
	}

	const row = (n: number) => screen.getByRole('button', { name: new RegExp(`^Solve ${n}:`) });
	/** Time, Ao5, Ao12: how each is marked. */
	const marks = (n: number) =>
		[...row(n).children]
			.slice(1)
			.map((el) =>
				['pb-best', 'session-best', 'text-success'].find((c) => el.classList.contains(c))
			);

	it('marks every single that was a PB, and the current best apart from the old ones', () => {
		setup([20, 21, 19, null, 19, 18]);
		expect([1, 2, 3, 4, 5, 6].map((n) => marks(n)[0])).toEqual([
			'text-success',
			undefined,
			'text-success',
			undefined,
			undefined,
			'pb-best'
		]);
		expect(row(3).getAttribute('aria-label')).toBe('Solve 3: 19.00, PB: single');
		expect(row(2).getAttribute('aria-label')).toBe('Solve 2: 21.00');
		expect(row(6).getAttribute('aria-label')).toBe('Solve 6: 18.00, PB: single, Ao5');
	});

	it('marks the averages in their own cells', () => {
		setup([...Array<number>(12).fill(20), 30]);
		expect(marks(1)).toEqual(['pb-best', undefined, undefined]);
		expect(marks(5)).toEqual([undefined, 'pb-best', undefined]);
		expect(marks(12)).toEqual([undefined, undefined, 'pb-best']);
		expect(marks(13)).toEqual([undefined, undefined, undefined]);
	});

	it('tells the best of the session from a PB, and leaves its older records unmarked', () => {
		setup([20, 19, 18], []);
		expect([1, 2, 3].map((n) => marks(n)[0])).toEqual([undefined, undefined, 'session-best']);
		expect(row(3).getAttribute('aria-label')).toBe('Solve 3: 18.00, session best: single');
	});

	it('marks nothing until the PBs are known', () => {
		setup([20, 19], 'unknown');
		expect(marks(2)[0]).toBeUndefined();
		expect(row(2).getAttribute('aria-label')).toBe('Solve 2: 19.00');
	});

	it('marks nothing when all are DNFs', () => {
		setup([null, null]);
		expect(marks(1)[0]).toBeUndefined();
	});
});
