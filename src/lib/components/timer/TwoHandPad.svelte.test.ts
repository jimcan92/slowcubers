import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import TwoHandPad from './TwoHandPad.svelte';
import type { SolveResult } from '#lib/timer/machine.ts';

let t = 0;
/** Fingers on the screen, as the browser counts them: the first one is primary. */
const touching = new Set<number>();

function advance(ms: number) {
	t += ms;
	vi.advanceTimersByTime(ms);
	flushSync();
}

const text = (id: string) => screen.getByTestId(id).textContent?.trim();
const pad = (side: string) => document.querySelector<HTMLElement>(`[data-hand="${side}"]`)!;
const phase = () => document.querySelector('[data-phase]')!.getAttribute('data-phase');
const lit = () => ['left', 'right'].filter((side) => pad(side).dataset.down === 'true');

const LEFT = { x: 100, y: 10 };
const RIGHT = { x: 700, y: 10 };

type Spot = 'left' | 'right' | { x: number; y: number };

function down(id: number, at: Spot) {
	const isPrimary = !touching.size;
	touching.add(id);
	const target = typeof at === 'string' ? pad(at) : document.body;
	const { x, y } = at === 'left' ? LEFT : at === 'right' ? RIGHT : at;
	const init = {
		pointerId: id,
		pointerType: 'touch',
		isPrimary,
		button: 0,
		clientX: x,
		clientY: y
	};
	fireEvent.pointerDown(target, init);
	flushSync();
}
function up(...ids: number[]) {
	for (const id of ids) {
		touching.delete(id);
		fireEvent.pointerUp(document.body, { pointerId: id, pointerType: 'touch' });
	}
	flushSync();
}
function lost(id: number) {
	touching.delete(id);
	fireEvent.pointerCancel(document.body, { pointerId: id, pointerType: 'touch' });
	flushSync();
}

function size(width: number, height: number) {
	(window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({
		width,
		height
	});
}

function setup(props: Record<string, unknown> = {}) {
	const solves: SolveResult[] = [];
	const phases: string[] = [];
	const { component, rerender } = render(TwoHandPad, {
		props: {
			now: () => t,
			inspection: false,
			sound: false,
			onsolve: (r: SolveResult) => solves.push(r),
			onphase: (p: string) => phases.push(p),
			...props
		}
	});
	return { component, rerender, solves, phases };
}

/** Both hands down, held and up. */
function start() {
	down(1, 'left');
	down(2, 'right');
	advance(300);
	up(1, 2);
	expect(phase()).toBe('running');
}

beforeEach(() => {
	t = 1000;
	touching.clear();
	size(800, 400);
	vi.useFakeTimers({
		toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame']
	});
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('TwoHandPad: start', () => {
	it('one hand alone only lights its own pad', () => {
		const { phases } = setup();
		down(1, 'left');
		expect(lit()).toEqual(['left']);
		expect(text('phase-label')).toBe('Now the other hand');
		advance(2000);
		// Another finger of the same hand is not the other hand.
		down(2, 'left');
		advance(2000);
		up(1, 2);
		expect(lit()).toEqual([]);
		expect(phases).toEqual([]);
	});

	it.each([1, 2])('both hold, and lifting hand %i starts', (first) => {
		const { phases } = setup();
		down(1, 'left');
		advance(500);
		down(2, 'right');
		expect(phase()).toBe('holding');
		// The hold counts from the second hand.
		advance(299);
		expect(phase()).toBe('holding');
		advance(1);
		expect(phase()).toBe('ready');
		expect(text('phase-label')).toBe('Release to start');
		up(first);
		expect(phase()).toBe('running');
		advance(1000);
		up(3 - first);
		expect(phases).toEqual(['holding', 'ready', 'running']);
	});

	it('uses the hold of the settings', () => {
		setup({ holdMs: 1000 });
		down(1, 'left');
		down(2, 'right');
		advance(900);
		up(1);
		expect(phase()).toBe('idle');
		// The other hand still lies there, and is enough of a pair.
		expect(lit()).toEqual(['right']);
		down(3, 'left');
		advance(1000);
		up(3);
		expect(phase()).toBe('running');
	});

	it('a hand with several fingers lifts with the last one', () => {
		setup();
		down(1, 'left');
		down(2, 'right');
		down(3, 'right');
		advance(300);
		up(2);
		expect(phase()).toBe('ready');
		up(3);
		expect(phase()).toBe('running');
	});

	it('a touch the system takes, or a window in the background, does not start', () => {
		setup();
		down(1, 'left');
		down(2, 'right');
		advance(300);
		lost(1);
		expect(phase()).toBe('idle');
		up(2);
		down(1, 'left');
		down(2, 'right');
		advance(300);
		fireEvent.blur(window);
		flushSync();
		expect(phase()).toBe('idle');
		expect(lit()).toEqual([]);
	});

	it('waits for the scramble', () => {
		const { phases } = setup({ disabled: true });
		expect(text('phase-label')).toBe('Waiting for the scramble…');
		down(1, 'left');
		down(2, 'right');
		advance(500);
		up(1, 2);
		expect(phases).toEqual([]);
	});

	it('a touch beside an open menu only closes it', () => {
		setup();
		const menu = document.body.appendChild(document.createElement('details'));
		menu.className = 'dropdown';
		menu.open = true;
		down(1, 'left');
		expect(lit()).toEqual([]);
		menu.remove();
	});

	it('Space works as both hands, and any key stops', () => {
		const { solves } = setup();
		const space = { code: 'Space', key: ' ' };
		fireEvent.keyDown(window, space);
		advance(300);
		fireEvent.keyUp(window, space);
		flushSync();
		expect(phase()).toBe('running');
		advance(1500);
		fireEvent.keyDown(window, { code: 'KeyS', key: 's' });
		expect(solves).toMatchObject([{ timeMs: 1500 }]);
	});
});

describe('TwoHandPad: inspection', () => {
	it.each(['left', 'right'] as const)('the %s hand begins it, and both start the solve', (side) => {
		const { solves } = setup({ inspection: true });
		expect(text('phase-label')).toBe('Tap a pad to inspect');
		down(1, side);
		expect(phase()).toBe('inspecting');
		advance(500);
		up(1);
		// One hand again is not enough for the solve.
		down(1, side);
		advance(500);
		expect(phase()).toBe('inspecting');
		up(1);
		advance(7500);
		expect(text('warning')).toBe('8 seconds');
		down(1, 'left');
		down(2, 'right');
		expect(phase()).toBe('holding');
		advance(300);
		up(1, 2);
		expect(phase()).toBe('running');
		advance(2000);
		down(1, LEFT);
		down(2, RIGHT);
		expect(solves).toEqual([{ timeMs: 2000, penalty: 'none', inspectionMs: 8800 }]);
	});

	it('the hand that began it must lift before it is half of the start', () => {
		setup({ inspection: true });
		down(1, 'left');
		down(2, 'right');
		advance(1000);
		expect(phase()).toBe('inspecting');
		up(1);
		down(3, 'left');
		expect(phase()).toBe('holding');
	});

	it('hands that lie there when the time runs out start nothing', () => {
		const { solves } = setup({ inspection: true });
		down(1, 'left');
		down(2, 'right');
		up(1, 2);
		advance(16_900);
		down(1, 'left');
		down(2, 'right');
		advance(200);
		expect(solves).toMatchObject([{ penalty: 'dnf' }]);
		expect(phase()).toBe('stopped');
		advance(1000);
		up(1);
		down(3, 'left');
		expect(phase()).toBe('stopped');
		up(2, 3);
		down(1, 'left');
		down(2, 'right');
		expect(phase()).toBe('inspecting');
	});

	it('Escape and Back end it, and the hands that lie there do not begin another', () => {
		const { component } = setup({ inspection: true });
		down(1, 'left');
		down(2, 'right');
		up(1, 2);
		fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
		flushSync();
		expect(phase()).toBe('idle');
		down(1, 'left');
		down(2, 'right');
		component.back();
		flushSync();
		advance(1000);
		up(1, 2);
		expect(phase()).toBe('idle');
		down(1, 'left');
		expect(phase()).toBe('inspecting');
	});
});

describe('TwoHandPad: stop', () => {
	it('needs a hand on each half, anywhere; the second one gives the time', () => {
		const { solves } = setup();
		start();
		advance(1000);
		down(1, LEFT);
		down(2, { x: 399, y: 390 });
		advance(100);
		expect(solves).toEqual([]);
		down(3, { x: 401, y: 5 });
		expect(solves).toMatchObject([{ timeMs: 1100, penalty: 'none' }]);
		expect(text('announce')).toBe('Time 1.10');
	});

	it('needs both at the same time', () => {
		const { solves } = setup();
		start();
		advance(1000);
		down(1, LEFT);
		up(1);
		down(2, RIGHT);
		up(2);
		expect(solves).toEqual([]);
		down(2, RIGHT);
		advance(50);
		down(1, LEFT);
		expect(solves).toMatchObject([{ timeMs: 1050 }]);
	});

	it('the hand that stays after the start is not half of it', () => {
		const { solves } = setup();
		down(1, 'left');
		down(2, 'right');
		advance(300);
		up(1);
		advance(20);
		down(3, LEFT);
		expect(solves).toEqual([]);
		expect(phase()).toBe('running');
	});

	it('halves an upright screen across, as the page lies on its side there', () => {
		size(400, 800);
		const { solves } = setup();
		start();
		advance(1000);
		down(1, { x: 10, y: 100 });
		down(2, { x: 390, y: 390 });
		expect(solves).toEqual([]);
		down(3, { x: 10, y: 410 });
		expect(solves).toHaveLength(1);
	});

	it('its hands start nothing, and the next solve can begin 200 ms after it', () => {
		const { solves, phases } = setup();
		start();
		advance(1000);
		down(1, 'left');
		down(2, 'right');
		expect(lit()).toEqual([]);
		// One bounces while the other lies there.
		up(1);
		advance(500);
		down(3, 'left');
		advance(500);
		up(2, 3);
		expect(phase()).toBe('stopped');
		start();
		advance(1000);
		down(1, 'left');
		down(2, 'right');
		advance(60);
		up(1, 2);
		advance(139);
		down(1, 'left');
		expect(lit()).toEqual([]);
		up(1);
		advance(1);
		start();
		expect(solves).toHaveLength(2);
		expect(phases.filter((p) => p === 'running')).toHaveLength(3);
	});

	it('its taps click nothing that comes back under them', () => {
		setup();
		start();
		advance(1000);
		down(1, LEFT);
		down(2, RIGHT);
		up(1, 2);
		const button = document.body.appendChild(document.createElement('button'));
		const clicked = vi.fn();
		button.addEventListener('click', clicked);
		fireEvent.click(button, { detail: 1 });
		expect(clicked).not.toHaveBeenCalled();
		down(1, LEFT);
		up(1);
		advance(300);
		down(1, LEFT);
		up(1);
		fireEvent.click(button, { detail: 1 });
		expect(clicked).toHaveBeenCalledOnce();
		button.remove();
	});

	it('Back stops too', () => {
		const { component, solves } = setup();
		start();
		advance(700);
		component.back();
		expect(solves).toMatchObject([{ timeMs: 700 }]);
	});
});

describe('TwoHandPad: what it shows', () => {
	it('keeps the pads while solving, and lights the first hand of the stop', () => {
		setup();
		start();
		for (const side of ['left', 'right']) expect(pad(side).className).not.toContain('invisible');
		down(1, LEFT);
		expect(lit()).toEqual(['left']);
	});

	it('hides the time while solving, but not the result', () => {
		setup({ hideTime: true });
		start();
		advance(1230);
		expect(text('time')).toBe('Solving');
		down(1, LEFT);
		down(2, RIGHT);
		expect(text('time')).toBe('1.23');
	});

	it('marks and announces a PB, and shows an edited result', async () => {
		const { rerender } = setup();
		start();
		advance(1000);
		down(1, LEFT);
		down(2, RIGHT);
		await rerender({ records: { pbs: ['single'], session: ['ao5'] }, stoppedText: '3.00+' });
		expect(text('time')).toBe('3.00+');
		expect(text('records')).toMatch(/^PB single\s+Session best Ao5$/);
		expect(text('announce')).toMatch(/New PB: single\. Session best: Ao5$/);
		expect(screen.getByTestId('pb-burst')).toBeTruthy();
	});
});
