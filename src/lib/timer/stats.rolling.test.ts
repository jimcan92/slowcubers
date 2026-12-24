import { describe, expect, it } from 'vitest';
import {
	averageOf,
	meanOf,
	pbHistory,
	eventPbs,
	eventStats,
	newestAo100Mark,
	newestMark,
	recordsBeaten,
	recordsBySession,
	rollingAverage,
	resultOf,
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

/** A solve of `session` for each time in seconds (null: DNF), made one after another. */
function made(list: [session: string, seconds: number | null][]) {
	return list.map(([sessionId, t], i) => ({
		sessionId,
		createdAt: 1000 + i,
		timeMs: (t ?? 0) * 1000,
		penalty: t === null ? ('dnf' as const) : ('none' as const)
	}));
}

/** What the last solve beat, seen from its own session. */
function last(list: [session: string, seconds: number | null][]) {
	const solves = made(list);
	const own = solves.filter((s) => s.sessionId === list.at(-1)![0]);
	const { pbs } = sessionStats(own.map(resultOf));
	const others = recordsBySession(solves.filter((s) => !own.includes(s)));
	return recordsBeaten(pbs, others, (i) => own[i].createdAt, own.length - 1);
}
const one = (...times: (number | null)[]) =>
	last(times.map((t) => ['a', t] as [string, number | null]));
const none = { pbs: [], session: [] };

describe('what a solve beats', () => {
	it('the first single or average beats nothing', () => {
		expect(one(10)).toEqual(none);
		expect(one(null, 10)).toEqual(none);
		expect(one(10, 10, 10, 10, 9)).toEqual({ pbs: ['single'], session: [] });
	});

	it('in the only session, a record is a PB and not also a session best', () => {
		expect(one(10, 9)).toEqual({ pbs: ['single'], session: [] });
		expect(one(12, 12, 12, 12, 12, 11, 10)).toEqual({ pbs: ['single', 'ao5'], session: [] });
	});

	it('ties and DNFs beat nothing', () => {
		expect(one(10, 10)).toEqual(none);
		expect(one(10, null)).toEqual(none);
	});

	it('a new session: nothing for its first slower solve, then session bests, then a PB', () => {
		const old: [string, number][] = [['a', 10]];
		expect(last([...old, ['b', 13]])).toEqual(none);
		expect(last([...old, ['b', 13], ['b', 12]])).toEqual({ pbs: [], session: ['single'] });
		expect(last([...old, ['b', 13], ['b', 10]])).toEqual({ pbs: [], session: ['single'] });
		expect(last([...old, ['b', 13], ['b', 9]])).toEqual({ pbs: ['single'], session: [] });
		// Also as the first solve of the session.
		expect(last([...old, ['b', 9]])).toEqual({ pbs: ['single'], session: [] });
	});

	it('a solve can set a PB and a session best of different kinds', () => {
		const a = [10, 10, 10, 10, 10].map((t) => ['a', t] as [string, number]);
		const b = [20, 20, 20, 20, 20, 19, 9].map((t) => ['b', t] as [string, number]);
		expect(last([...a, ...b])).toEqual({ pbs: ['single'], session: ['ao5'] });
	});
});

describe('eventStats', () => {
	it('keeps averages inside their session', () => {
		const st = eventStats(
			made([
				['a', 10],
				['a', 10],
				['a', 10],
				['a', 10],
				['b', 5],
				['b', 5],
				['a', 10],
				['b', 5]
			])
		);
		expect(st.count).toBe(8);
		expect(st.single).toEqual({ current: 5000, best: 5000 });
		expect(st.series.ao5.map((v) => v ?? 0)).toEqual([0, 0, 0, 0, 0, 0, 10_000, 0]);
		expect(st.ao5).toEqual({ current: undefined, best: 10_000 });
		expect(st.mo3).toEqual({ current: 5000, best: 5000 });
		expect(st.mean).toBe(8125);
	});

	it('is the same as sessionStats for one session', () => {
		const r = random(150);
		const solves = r.map((ms, i) => ({
			sessionId: 'a',
			createdAt: i,
			timeMs: ms ?? 0,
			penalty: ms === null ? ('dnf' as const) : ('none' as const)
		}));
		expect(eventStats(solves)).toEqual(sessionStats(r));
	});

	it('has the PBs that eventPbs finds from each session', () => {
		const names = ['a', 'b', 'c'];
		const solves = made(
			random(300).map((ms, i) => [names[(i * 7) % 3], ms === null ? null : ms / 1000])
		);
		const found = names.flatMap((name) => {
			const own = solves.filter((s) => s.sessionId === name);
			const others = recordsBySession(solves.filter((s) => s.sessionId !== name));
			const at = (i: number) => own[i].createdAt;
			return eventPbs(sessionStats(own.map(resultOf)).pbs, others, at).map(
				({ index, kind, value }) => `${solves.indexOf(own[index])} ${kind} ${value}`
			);
		});
		const all = eventStats(solves).pbs.map((p) => `${p.index} ${p.kind} ${p.value}`);
		expect(found.sort()).toEqual(all.sort());
	});

	it('handles 10,000 solves in 20 sessions quickly', () => {
		const solves = made(random(10_000).map((ms, i) => [`s${i % 20}`, ms && ms / 1000]));
		const start = performance.now();
		eventStats(solves);
		expect(performance.now() - start).toBeLessThan(250);
	});
});

describe('newestMark', () => {
	const st = sessionStats([10_000, 9000]);

	it('tells a PB, a session best and neither apart', () => {
		expect(newestMark(st, st.pbs, 'single')).toBe('pb');
		expect(newestMark(st, [], 'single')).toBe('session');
		expect(newestMark(st, undefined, 'single')).toBeUndefined();
		expect(newestMark(st, st.pbs, 'ao5')).toBeUndefined();
		const slower = sessionStats([9000, 10_000]);
		expect(newestMark(slower, slower.pbs, 'single')).toBeUndefined();
	});
});

describe('newestAo100Mark', () => {
	const solves = (session: string, seconds: number, count = 100) =>
		made(Array.from({ length: count }, () => [session, seconds]));
	const own = (...times: number[]) => sessionStats(times.map((t) => t * 1000));
	const ten = Array<number>(100).fill(10);
	const later = 1_000_000;

	it('needs 100 solves, and a better one than before', () => {
		expect(newestAo100Mark(own(...ten.slice(1)), [], later)).toBeUndefined();
		expect(newestAo100Mark(own(...ten), [], later)).toBe('pb');
		expect(newestAo100Mark(own(...ten, 10), [], later)).toBeUndefined();
		expect(newestAo100Mark(own(...ten, ...Array(6).fill(9)), [], later)).toBe('pb');
		expect(newestAo100Mark(sessionStats(ten.map(() => null)), [], later)).toBeUndefined();
	});

	it('is a session best when another session had one as good by then', () => {
		const st = own(...ten);
		expect(newestAo100Mark(st, solves('b', 9), later)).toBe('session');
		expect(newestAo100Mark(st, solves('b', 11), later)).toBe('pb');
		expect(newestAo100Mark(st, solves('b', 9, 99), later)).toBe('pb');
		expect(newestAo100Mark(st, solves('b', 9), 0)).toBe('pb');
	});

	it('claims no more than is known of the other sessions', () => {
		expect(newestAo100Mark(own(...ten), undefined, later)).toBeUndefined();
		expect(newestAo100Mark(own(...ten), null, later)).toBe('session');
	});
});
