import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Phase } from '#lib/timer/machine.ts';
import { BackGuard } from './back-guard.ts';

const { pushState } = vi.hoisted(() => ({ pushState: vi.fn() }));
vi.mock('$app/navigation', () => ({ pushState }));

const back = vi.fn();
const onback = vi.fn();
let guard: BackGuard;

beforeEach(() => {
	for (const f of [pushState, back, onback]) f.mockReset();
	vi.stubGlobal('history', { back });
	guard = new BackGuard(() => true, onback);
});
afterEach(() => vi.unstubAllGlobals());

const press = (phase: Phase) => {
	guard.onpointerdown();
	guard.onphase(phase);
};
const release = (phase?: Phase) => {
	if (phase) guard.onphase(phase);
	guard.onpointerup();
};

describe('BackGuard', () => {
	it('back ends a solve without inspection', () => {
		press('holding');
		expect(pushState).not.toHaveBeenCalled();
		release('running');
		expect(pushState).toHaveBeenCalledOnce();
		onback.mockImplementation(() => guard.onphase('stopped'));
		guard.onpopstate();
		expect(onback).toHaveBeenCalledOnce();
		// That used up the entry.
		expect(back).not.toHaveBeenCalled();
	});

	it('one entry serves the inspection and its solve, and goes when the finger is up', () => {
		press('inspecting');
		release();
		press('holding');
		release('running');
		expect(pushState).toHaveBeenCalledOnce();
		press('stopped');
		expect(back).not.toHaveBeenCalled();
		release();
		expect(back).toHaveBeenCalledOnce();
		guard.onpopstate();
		expect(onback).not.toHaveBeenCalled();
	});

	it('leaves the entry to a back swipe whose touch stopped the timer', () => {
		press('holding');
		release('running');
		press('stopped');
		guard.onpointercancel();
		expect(back).not.toHaveBeenCalled();
		guard.onpopstate();
		expect(back).not.toHaveBeenCalled();

		// No swipe after all: the next solve uses the entry, and drops it.
		press('holding');
		release('running');
		press('stopped');
		guard.onpointercancel();
		press('holding');
		release('running');
		expect(pushState).toHaveBeenCalledTimes(2);
		press('stopped');
		release();
		expect(back).toHaveBeenCalledOnce();
	});

	it('drops the entry at once when nothing touches the screen', () => {
		press('inspecting');
		release();
		guard.onphase('stopped');
		expect(back).toHaveBeenCalledOnce();
	});

	it('a solve that starts while the last entry is still going gets its own after that', () => {
		press('inspecting');
		release();
		guard.onphase('idle');
		press('inspecting');
		release();
		expect(pushState).toHaveBeenCalledOnce();
		guard.onpopstate();
		expect(onback).not.toHaveBeenCalled();
		expect(pushState).toHaveBeenCalledTimes(2);
	});

	it('does nothing without a touch screen, or at rest', () => {
		guard.onpointerdown();
		release();
		guard.onpopstate();
		guard = new BackGuard(() => false, onback);
		press('holding');
		release('running');
		press('stopped');
		release();
		expect(pushState).not.toHaveBeenCalled();
		expect(back).not.toHaveBeenCalled();
	});
});
