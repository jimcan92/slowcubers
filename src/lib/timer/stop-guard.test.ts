import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STOP_MS, StopGuard } from './stop-guard.ts';

let guard: StopGuard;
beforeEach(() => {
	guard = new StopGuard();
});

const down = (pointerId: number, isPrimary = false) => ({ pointerId, isPrimary }) as PointerEvent;

/** Whether a click gets through to the page. */
function click(detail = 1) {
	const e = { detail, preventDefault: vi.fn(), stopPropagation: vi.fn() };
	guard.click(e as unknown as MouseEvent);
	return !e.stopPropagation.mock.calls.length;
}

describe('StopGuard', () => {
	it('ignores every press until the hands of the stop are up', () => {
		guard.stop(1, 2);
		guard.ended(1000);
		guard.gone(1);
		expect(guard.pointerdown(down(3), 5000, true)).toBe(true);
		guard.gone(2);
		// The press that was ignored counts too.
		expect(guard.pointerdown(down(4), 5000, true)).toBe(true);
		guard.gone(3);
		guard.gone(4);
		expect(guard.pointerdown(down(5), 5000, true)).toBe(false);
	});

	it(`takes a press within ${STOP_MS} ms for the rest of the stop`, () => {
		guard.stop(1);
		guard.ended(1000);
		guard.gone(1);
		expect(guard.partOf(1000 + STOP_MS - 1, 2)).toBe(true);
		guard.gone(2);
		expect(guard.partOf(1000 + STOP_MS, 3)).toBe(false);
	});

	it('forgets pointers whose release nobody saw, but not keys', () => {
		guard.stop(1, 'KeyS');
		guard.ended(0);
		expect(guard.pointerdown(down(2, true), 1000, true)).toBe(true);
		expect([1, 2, 'KeyS'].map((id) => guard.has(id))).toEqual([false, true, true]);
		guard.forget();
		expect(guard.partOf(1000, 3)).toBe(false);
	});

	it('swallows the one click of the tap that stopped', () => {
		expect(click()).toBe(true);
		guard.stop(1);
		expect(click(0)).toBe(true);
		expect(click()).toBe(false);
		expect(click()).toBe(true);

		// Not after a key, and not once a new press began.
		guard.stop('KeyS');
		expect(click()).toBe(true);
		guard.stop(1);
		guard.gone(1);
		guard.pointerdown(down(2, true), 1000, true);
		expect(click()).toBe(true);
	});
});
