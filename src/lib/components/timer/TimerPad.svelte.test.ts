import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import TimerPad from './TimerPad.svelte';
import type { SolveResult } from '#lib/timer/machine.ts';
import type { PbKind } from '#lib/timer/stats.ts';

let t = 0;
const now = () => t;

function advance(ms: number) {
	t += ms;
	vi.advanceTimersByTime(ms);
	flushSync();
}

const label = () => screen.getByTestId('phase-label').textContent?.trim();
const time = () => screen.getByTestId('time').textContent?.trim();
const announce = () => screen.getByTestId('announce').textContent?.trim();

function space(type: 'down' | 'up') {
	const init = { code: 'Space', key: ' ' };
	if (type === 'down') fireEvent.keyDown(window, init);
	else fireEvent.keyUp(window, init);
	flushSync();
}

function setup(props: Record<string, unknown> = {}) {
	const solves: SolveResult[] = [];
	const phases: string[] = [];
	const { component, rerender } = render(TimerPad, {
		props: {
			now,
			onsolve: (r: SolveResult) => solves.push(r),
			onphase: (p: string) => phases.push(p),
			...props
		}
	});
	return { component, rerender, solves, phases, button: screen.getByRole('button') };
}

beforeEach(() => {
	t = 1000;
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame']
	});
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('TimerPad', () => {
	it('does not start while a menu is open', () => {
		const { button, phases } = setup();
		const menu = document.body.appendChild(document.createElement('details'));
		menu.className = 'dropdown';
		menu.open = true;
		space('down');
		space('up');
		fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
		fireEvent.pointerUp(button, { pointerId: 1 });
		flushSync();
		expect(phases).toEqual([]);
		menu.remove();
		fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
		flushSync();
		expect(phases).toEqual(['inspecting']);
	});

	it('renders a text label for every state with the keyboard (inspection on)', () => {
		const { solves, phases, button } = setup();
		expect(label()).toBe('Press Space to inspect, then hold Space to start');
		expect(time()).toBe('0.00');
		expect(button.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
			/^0\.00 Press Space to inspect/
		);

		space('down');
		expect(label()).toBe('Inspecting 15');
		space('up');
		expect(label()).toBe('Inspecting 15');

		advance(8000);
		expect(label()).toBe('Inspecting 7');
		expect(time()).toBe('7');
		expect(screen.getByTestId('warning').textContent?.trim()).toBe('8 seconds');

		advance(4000);
		expect(screen.getByTestId('warning').textContent?.trim()).toBe('12 seconds');

		space('down');
		expect(label()).toBe('Hold…');
		advance(300);
		expect(label()).toBe('Release to start');

		space('up');
		expect(label()).toBe('Solving');
		expect(screen.queryByTestId('warning')).toBeNull();
		advance(2000);
		expect(time()).toBe('2.00');
		expect(announce()).toBe('');

		fireEvent.keyDown(window, { code: 'KeyA', key: 'a' });
		flushSync();
		expect(label()).toBe('Done. Hold Space for the next solve');
		expect(time()).toBe('2.00');
		expect(announce()).toBe('Time 2.00');
		expect(solves).toEqual([{ timeMs: 2000, penalty: 'none', inspectionMs: 12_300 }]);
		expect(phases).toEqual(['inspecting', 'holding', 'ready', 'running', 'stopped']);
	});

	it('shows +2 after 15 s of inspection and the announcement mentions it', () => {
		const { solves } = setup();
		space('down');
		space('up');
		advance(15_200);
		expect(time()).toBe('+2');
		expect(label()).toBe('Inspecting: start now (+2)');
		space('down');
		advance(300);
		space('up');
		advance(1000);
		space('down');
		expect(solves[0].penalty).toBe('plus2');
		expect(time()).toBe('3.00+');
		expect(announce()).toBe('Time 3.00, including a 2 second penalty');
	});

	it('ends inspection at 17 s as DNF', () => {
		const { solves } = setup();
		space('down');
		space('up');
		advance(17_000);
		expect(time()).toBe('DNF');
		expect(announce()).toBe('Time DNF');
		expect(solves[0]).toEqual({ timeMs: 0, penalty: 'dnf', inspectionMs: 17_000 });
	});

	it('pointer events drive it (touch, inspection off)', () => {
		const { solves, button } = setup({ inspection: false, touch: true });
		expect(label()).toBe('Tap and hold to start');
		fireEvent.pointerDown(button, { pointerType: 'touch', pointerId: 1 });
		flushSync();
		expect(label()).toBe('Hold…');
		advance(299);
		fireEvent.pointerUp(button, { pointerType: 'touch', pointerId: 1 });
		flushSync();
		expect(label()).toBe('Tap and hold to start');

		fireEvent.pointerDown(button, { pointerType: 'touch', pointerId: 1 });
		advance(300);
		expect(label()).toBe('Release to start');
		fireEvent.pointerUp(button, { pointerType: 'touch', pointerId: 1 });
		flushSync();
		expect(label()).toBe('Solving');
		advance(1500);
		fireEvent.pointerDown(document.body, { pointerType: 'touch', pointerId: 2 });
		flushSync();
		expect(label()).toBe('Done. Tap and hold for the next solve');
		expect(solves).toEqual([{ timeMs: 1500, penalty: 'none', inspectionMs: null }]);
		fireEvent.pointerUp(document.body, { pointerType: 'touch', pointerId: 2 });
	});

	it('the tap that stops the timer does not click what is under it', () => {
		const { solves, button } = setup({ inspection: false, touch: true });
		const best = document.createElement('button');
		const clicked = vi.fn();
		best.addEventListener('click', clicked);
		document.body.append(best);
		const finger = { pointerType: 'touch', pointerId: 1, isPrimary: true };

		fireEvent.pointerDown(button, finger);
		advance(300);
		fireEvent.pointerUp(button, finger);
		advance(1000);
		fireEvent.pointerDown(button, finger);
		// The other hand lands a moment later.
		fireEvent.pointerDown(document.body, { ...finger, pointerId: 2, isPrimary: false });
		fireEvent.pointerUp(button, finger);
		fireEvent.click(best, { detail: 1 });
		expect(solves).toHaveLength(1);
		expect(clicked).not.toHaveBeenCalled();

		// The next tap works as usual.
		fireEvent.pointerDown(best, finger);
		fireEvent.pointerUp(best, finger);
		fireEvent.click(best, { detail: 1 });
		expect(clicked).toHaveBeenCalledOnce();
		best.remove();
	});

	it('ignores right clicks', () => {
		const { button } = setup({ inspection: false });
		fireEvent.pointerDown(button, { pointerType: 'mouse', button: 2 });
		flushSync();
		expect(label()).toBe('Hold Space to start');
	});

	it('Escape cancels inspection', () => {
		const { solves } = setup();
		space('down');
		space('up');
		fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
		flushSync();
		expect(label()).toBe('Press Space to inspect, then hold Space to start');
		fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
		expect(solves).toEqual([]);
	});

	it('Enter on the focused button works like Space; modifiers do not stop the timer', () => {
		const { button, solves } = setup({ inspection: false });
		fireEvent.keyDown(button, { key: 'Enter', code: 'Enter' });
		advance(300);
		fireEvent.keyUp(button, { key: 'Enter', code: 'Enter' });
		flushSync();
		expect(label()).toBe('Solving');
		fireEvent.keyDown(window, { key: 'Shift', code: 'ShiftLeft' });
		flushSync();
		expect(label()).toBe('Solving');
		advance(1000);
		fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
		flushSync();
		expect(solves[0].timeMs).toBe(1000);
	});

	it('Space in a form field does not start the timer', () => {
		setup({ inspection: false });
		const input = document.createElement('input');
		document.body.append(input);
		fireEvent.keyDown(input, { code: 'Space', key: ' ' });
		flushSync();
		expect(label()).toBe('Hold Space to start');
		input.remove();
	});

	it('cannot start while waiting for a scramble', () => {
		setup({ disabled: true });
		expect(label()).toBe('Waiting for the scramble…');
		space('down');
		expect(label()).toBe('Waiting for the scramble…');
		expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
	});

	it('shows the edited result text after a stop and clears the announcement on the next start', async () => {
		const { button } = setup({ inspection: false, stoppedText: '1.00+' });
		space('down');
		advance(300);
		space('up');
		advance(1000);
		space('down');
		expect(time()).toBe('1.00+');
		expect(announce()).toBe('Time 1.00');
		space('up');
		space('down');
		expect(label()).toBe('Hold…');
		expect(announce()).toBe('');
		expect(button.isConnected).toBe(true);
	});

	it('works without an injected clock', () => {
		render(TimerPad, { props: { inspection: false } });
		space('down');
		expect(label()).toBe('Hold…');
		space('up');
		expect(label()).toBe('Hold Space to start');
	});
	it('hides the running time when hideTime is on, but shows inspection and the result', () => {
		const { button } = setup({ hideTime: true });
		space('down');
		space('up');
		expect(time()).toBe('15');
		space('down');
		advance(300);
		space('up');
		expect(label()).toBe('Solving');
		advance(1234);
		expect(time()).toBe('Solving');
		expect(button.textContent).not.toMatch(/\d/);
		expect(announce()).toBe('');
		fireEvent.keyDown(window, { code: 'KeyS', key: 's' });
		flushSync();
		expect(time()).toBe('1.23');
		expect(announce()).toBe('Time 1.23');
	});

	describe('yieldPress: a press that becomes a swipe', () => {
		const finger = { pointerType: 'touch', pointerId: 1, isPrimary: true };

		function touchSetup(props: Record<string, unknown> = {}) {
			const { component, ...rest } = setup({ touch: true, ...props });
			const down = () => {
				fireEvent.pointerDown(rest.button, finger);
				flushSync();
			};
			const up = () => {
				fireEvent.pointerUp(rest.button, finger);
				flushSync();
			};
			const yieldPress = () => {
				const done = component.yieldPress();
				flushSync();
				return done;
			};
			return { ...rest, down, up, yieldPress };
		}

		it('ends the inspection it started, for good', () => {
			const { solves, phases, down, up, yieldPress } = touchSetup();
			down();
			expect(label()).toBe('Inspecting 15');
			advance(50);
			expect(yieldPress()).toBe(true);
			up();
			advance(20_000);
			expect(phases).toEqual(['inspecting', 'idle']);
			expect(time()).toBe('0.00');
			expect(solves).toEqual([]);
			// The next tap works as usual.
			down();
			up();
			expect(label()).toBe('Inspecting 15');
		});

		it.each([true, false])('keeps the result on display (inspection %s)', (inspection) => {
			const { solves, phases, down, up, yieldPress } = touchSetup({ inspection });
			if (inspection) {
				down();
				up();
			}
			down();
			advance(300);
			up();
			advance(1500);
			down();
			up();
			expect(time()).toBe('1.50');

			down();
			advance(50);
			expect(time()).not.toBe('1.50');
			expect(yieldPress()).toBe(true);
			up();
			advance(20_000);
			expect(time()).toBe('1.50');
			expect(label()).toBe('Done. Tap and hold for the next solve');
			expect(phases.at(-1)).toBe('stopped');
			expect(solves).toHaveLength(1);
		});

		it('refuses once the hold is ready, and the release starts the solve', () => {
			const { down, up, yieldPress } = touchSetup({ inspection: false });
			down();
			// The clock is there, the timeout is late.
			t += 300;
			expect(yieldPress()).toBe(false);
			expect(label()).toBe('Release to start');
			up();
			expect(label()).toBe('Solving');
			expect(yieldPress()).toBe(false);
			expect(label()).toBe('Solving');
		});

		it('jitter during a hold does not cancel it', () => {
			const { button, down, up } = touchSetup({ inspection: false });
			down();
			for (const clientX of [210, 190, 205]) {
				fireEvent.pointerMove(button, { ...finger, clientX, clientY: 300 });
				advance(100);
			}
			expect(label()).toBe('Release to start');
			up();
			expect(label()).toBe('Solving');
		});

		it('has nothing to undo at rest', () => {
			const { phases, yieldPress } = touchSetup({ disabled: true });
			expect(yieldPress()).toBe(true);
			expect(phases).toEqual([]);
		});
	});

	describe('PBs', () => {
		const badge = () => screen.queryByTestId('records')?.textContent?.replace(/\s+/g, ' ').trim();
		const burst = () => screen.queryByTestId('pb-burst');
		const green = () => screen.getByTestId('time').classList.contains('text-success');

		/** A solve just stopped, not saved yet. */
		function stopped() {
			const pad = setup({ inspection: false, touch: true });
			space('down');
			advance(300);
			space('up');
			advance(1000);
			space('down');
			space('up');
			expect(burst()).toBeNull();
			const pbs = async (kinds: PbKind[], session: PbKind[] = []) => {
				await pad.rerender({ records: { pbs: kinds, session } });
				flushSync();
			};
			return { ...pad, pbs };
		}

		it('celebrates once, and keeps the colour and badge', async () => {
			const { pbs } = stopped();
			await pbs(['single', 'ao5']);
			expect(badge()).toBe('PB single · Ao5');
			expect(green()).toBe(true);
			expect(burst()?.getAttribute('aria-hidden')).toBe('true');
			expect(announce()?.replace(/\s+/g, ' ')).toBe('Time 1.00 New PB: single, Ao5');
			advance(1000);
			expect(burst()).toBeNull();
			expect(badge()).toBe('PB single · Ao5');
		});

		it('a penalty takes it away; taking the penalty back does not play it again', async () => {
			const { pbs } = stopped();
			await pbs(['single']);
			await pbs([]);
			expect(badge()).toBeUndefined();
			expect(green()).toBe(false);
			expect(burst()).toBeNull();
			await pbs(['single']);
			expect(badge()).toBe('PB single');
			expect(burst()).toBeNull();
		});

		it('a solve that was no PB when saved never celebrates later', async () => {
			const { pbs } = stopped();
			await pbs([]);
			await pbs(['single']);
			expect(badge()).toBe('PB single');
			expect(burst()).toBeNull();
		});

		it('the next press ends it, and a swipe back does not play it again', async () => {
			const { pbs, button, component } = stopped();
			await pbs(['single']);
			expect(burst()).not.toBeNull();
			fireEvent.pointerDown(button, { pointerType: 'touch', pointerId: 1 });
			flushSync();
			expect(label()).toBe('Hold…');
			expect(burst()).toBeNull();
			expect(badge()).toBeUndefined();
			component.yieldPress();
			flushSync();
			expect(badge()).toBe('PB single');
			expect(burst()).toBeNull();
		});

		it('hiding the pad ends it', async () => {
			const { pbs } = stopped();
			await pbs(['single']);
			fireEvent(burst()!, new Event('animationcancel', { bubbles: true }));
			flushSync();
			expect(burst()).toBeNull();
			expect(badge()).toBe('PB single');
		});

		it('a session best gets a badge in another colour, and no burst', async () => {
			const { pbs } = stopped();
			await pbs([], ['single']);
			expect(badge()).toBe('Session best single');
			expect(burst()).toBeNull();
			expect(green()).toBe(false);
			expect(screen.getByTestId('time').classList.contains('text-info')).toBe(true);
			expect(announce()?.replace(/\s+/g, ' ')).toBe('Time 1.00 Session best: single');
		});

		it('names the PB first when a solve sets both', async () => {
			const { pbs } = stopped();
			await pbs(['single'], ['ao5', 'ao12']);
			expect(badge()).toBe('PB single Session best Ao5 · Ao12');
			expect(green()).toBe(true);
			expect(burst()).not.toBeNull();
		});

		it('shows nothing before a solve', () => {
			setup({ records: { pbs: ['single'], session: [] } });
			expect(badge()).toBeUndefined();
			expect(green()).toBe(false);
		});
	});
});
