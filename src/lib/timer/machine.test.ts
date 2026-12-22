import { describe, expect, it } from 'vitest';
import {
	TimerMachine,
	inspectionPenalty,
	type MachineOptions,
	type SolveResult
} from './machine.ts';
import { eventLabel, isEventId, tnoodleKey, usesInspection } from './events.ts';

function setup(opts: MachineOptions = {}) {
	let t = 0;
	const solves: SolveResult[] = [];
	const warnings: number[] = [];
	const phases: string[] = [];
	const m = new TimerMachine({
		now: () => t,
		onSolve: (r) => solves.push(r),
		onWarning: (w) => warnings.push(w),
		onChange: (p) => phases.push(p),
		...opts
	});
	return {
		m,
		solves,
		warnings,
		phases,
		at: (ms: number) => {
			t = ms;
			return ms;
		}
	};
}

/** Start inspection at 0, then start the solve with a 300 ms hold released at `releaseAt`. */
function startAfterInspection(releaseAt: number) {
	const s = setup();
	s.m.press(s.at(0));
	s.m.release(s.at(50));
	s.m.press(s.at(releaseAt - 300));
	s.m.release(s.at(releaseAt));
	return s;
}

describe('inspectionPenalty', () => {
	it.each([
		[0, 'none'],
		[14_999, 'none'],
		[15_000, 'plus2'],
		[16_999, 'plus2'],
		[17_000, 'dnf']
	] as const)('%i ms → %s', (ms, p) => {
		expect(inspectionPenalty(ms)).toBe(p);
	});
});

describe('TimerMachine with inspection', () => {
	it('press starts inspection and its release is ignored', () => {
		const s = setup();
		s.m.press(s.at(0));
		expect(s.m.phase).toBe('inspecting');
		s.m.release(s.at(100));
		expect(s.m.phase).toBe('inspecting');
		expect(s.m.inspectionElapsed(s.at(4000))).toBe(4000);
	});

	it.each([
		[14_999, 'none'],
		[15_000, 'plus2'],
		[16_999, 'plus2']
	] as const)('starting at %i ms of inspection gives %s', (start, penalty) => {
		const s = startAfterInspection(start);
		expect(s.m.phase).toBe('running');
		s.m.press(s.at(start + 2000));
		expect(s.solves).toEqual([{ timeMs: 2000, penalty, inspectionMs: start }]);
	});

	it('ends inspection automatically at 17.000 s as DNF', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(10));
		expect(s.m.tick(s.at(16_999))).toBe(false);
		expect(s.m.phase).toBe('inspecting');
		expect(s.m.tick(s.at(17_000))).toBe(true);
		expect(s.m.phase).toBe('stopped');
		expect(s.solves).toEqual([{ timeMs: 0, penalty: 'dnf', inspectionMs: 17_000 }]);
	});

	it('a late press or release at 17 s is a DNF, not a start', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(10));
		s.m.press(s.at(17_200));
		expect(s.m.phase).toBe('stopped');
		expect(s.solves[0].penalty).toBe('dnf');

		const h = setup();
		h.m.press(h.at(0));
		h.m.release(h.at(10));
		h.m.press(h.at(16_800));
		h.m.release(h.at(17_100));
		expect(h.m.phase).toBe('stopped');
		expect(h.solves[0].penalty).toBe('dnf');
	});

	it('warns once at 8 s and once at 12 s', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(10));
		s.m.tick(s.at(7_999));
		expect(s.warnings).toEqual([]);
		s.m.tick(s.at(8_000));
		s.m.tick(s.at(8_500));
		s.m.tick(s.at(11_999));
		expect(s.warnings).toEqual([8]);
		s.m.tick(s.at(12_000));
		s.m.tick(s.at(13_000));
		expect(s.warnings).toEqual([8, 12]);
		expect([...s.m.warned]).toEqual([8, 12]);
	});

	it('warnings keep firing while holding', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(10));
		s.m.press(s.at(7_900));
		s.m.tick(s.at(8_200));
		expect(s.m.phase).toBe('ready');
		expect(s.warnings).toEqual([8]);
		expect(s.m.inspectionElapsed(s.at(8_300))).toBe(8_300);
	});

	it('an early release returns to inspecting', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(10));
		s.m.press(s.at(5_000));
		s.m.release(s.at(5_299));
		expect(s.m.phase).toBe('inspecting');
	});

	it('Escape cancels inspection and holds without a solve', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.cancel();
		expect(s.m.phase).toBe('idle');
		s.m.press(s.at(100));
		s.m.release(s.at(110));
		s.m.press(s.at(1000));
		s.m.tick(s.at(1400));
		expect(s.m.phase).toBe('ready');
		s.m.cancel();
		expect(s.m.phase).toBe('idle');
		s.m.release(s.at(1500));
		expect(s.m.phase).toBe('idle');
		expect(s.solves).toEqual([]);
	});

	it('a lost touch goes back to the inspection, however long the hold', () => {
		const s = setup();
		s.m.press(s.at(0));
		s.m.release(s.at(50));
		s.m.press(s.at(1000));
		s.m.release(s.at(2000), true);
		expect(s.m.phase).toBe('inspecting');
		expect(s.solves).toEqual([]);
	});

	it('cancel does nothing while running or idle', () => {
		const s = startAfterInspection(5000);
		s.m.cancel();
		expect(s.m.phase).toBe('running');
		const i = setup();
		i.m.cancel();
		expect(i.m.phase).toBe('idle');
	});
});

describe('TimerMachine without inspection', () => {
	it('hold 299 ms does not start; 300 ms does', () => {
		const s = setup({ inspection: false });
		s.m.press(s.at(0));
		expect(s.m.phase).toBe('holding');
		s.m.tick(s.at(299));
		expect(s.m.phase).toBe('holding');
		s.m.release(s.at(299));
		expect(s.m.phase).toBe('idle');

		s.m.press(s.at(1000));
		s.m.tick(s.at(1300));
		expect(s.m.phase).toBe('ready');
		s.m.release(s.at(1300));
		expect(s.m.phase).toBe('running');
	});

	it('release at exactly 300 ms starts even without a tick', () => {
		const s = setup({ inspection: false });
		s.m.press(s.at(0));
		s.m.release(s.at(300));
		expect(s.m.phase).toBe('running');
	});

	it('records release → stop and ignores the stopping release', () => {
		const s = setup({ inspection: false });
		s.m.press(s.at(1000));
		s.m.release(s.at(1400));
		expect(s.m.elapsed(s.at(2400))).toBe(1000);
		s.m.press(s.at(3400.4));
		expect(s.solves).toEqual([{ timeMs: 2000, penalty: 'none', inspectionMs: null }]);
		expect(s.m.elapsed(s.at(9999))).toBe(2000);
		s.m.release(s.at(3500));
		expect(s.m.phase).toBe('stopped');
		expect(s.phases).toEqual(['holding', 'ready', 'running', 'stopped']);
	});

	it('a new hold from stopped starts the next solve even if the stop key was never released', () => {
		const s = setup({ inspection: false });
		s.m.press(s.at(0));
		s.m.release(s.at(300));
		s.m.press(s.at(1000));
		expect(s.m.phase).toBe('stopped');
		s.m.press(s.at(2000));
		expect(s.m.phase).toBe('holding');
		expect(s.m.result).toBeNull();
		s.m.release(s.at(2300));
		expect(s.m.phase).toBe('running');
	});

	it('elapsed and active report idle state', () => {
		const s = setup({ inspection: false });
		expect(s.m.active).toBe(false);
		expect(s.m.elapsed()).toBe(0);
		expect(s.m.inspectionElapsed()).toBe(0);
		s.m.release(s.at(10));
		expect(s.m.phase).toBe('idle');
	});

	it('uses performance.now() by default', () => {
		const m = new TimerMachine({ inspection: false });
		m.press();
		expect(m.phase).toBe('holding');
		m.release();
		expect(m.phase).toBe('idle');
	});
});

describe('events', () => {
	it('looks up ids, labels and puzzles', () => {
		expect(isEventId('333')).toBe(true);
		expect(isEventId('nope')).toBe(false);
		expect(eventLabel('333fm')).toBe('3x3 FMC');
		expect(eventLabel('nope')).toBe('nope');
		expect(tnoodleKey('sq1')).toBe('sq1');
		expect(tnoodleKey('nope')).toBe('333');
	});

	it('BLD and FMC skip inspection', () => {
		expect(usesInspection('333', true)).toBe(true);
		expect(usesInspection('333', false)).toBe(false);
		for (const id of ['333bf', '444bf', '555bf', '333mbf', '333fm']) {
			expect(usesInspection(id, true)).toBe(false);
		}
	});

	it('a BLD machine (inspection off) goes straight to holding', () => {
		const s = setup({ inspection: usesInspection('333bf', true) });
		s.m.press(s.at(0));
		expect(s.m.phase).toBe('holding');
		s.m.release(s.at(400));
		s.m.press(s.at(60_400));
		expect(s.solves[0]).toEqual({ timeMs: 60_000, penalty: 'none', inspectionMs: null });
	});
});
