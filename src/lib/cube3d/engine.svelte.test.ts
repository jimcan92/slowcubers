import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAlg, parseAlg, SOLVED } from '#lib/algs/cube.ts';
import { fakeSize, fakeView } from '../../../tests/mocks/cube-view.ts';
import { CubeEngine } from './engine.ts';

let host: HTMLElement;
let canvas: HTMLCanvasElement;
let view: ReturnType<typeof fakeView>;
let engine: CubeEngine;
const onchange = vi.fn();
const onturn = vi.fn();
const onlost = vi.fn();

beforeEach(() => {
	vi.useFakeTimers();
	fakeSize(300, 300);
	host = document.createElement('div');
	host.setPointerCapture = () => {};
	canvas = document.createElement('canvas');
	host.append(canvas);
	document.body.append(host);
	view = fakeView();
	engine = new CubeEngine(host, canvas, view, { onchange, onturn, onlost });
	vi.advanceTimersByTime(100);
	vi.clearAllMocks();
});
afterEach(() => {
	engine.dispose();
	host.remove();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function pointer(type: string, x: number, y: number, init = {}) {
	host.dispatchEvent(
		new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true, ...init })
	);
}
function hide(hidden: boolean) {
	vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
	document.dispatchEvent(new Event('visibilitychange'));
}
const rotation = () => view.draw.mock.lastCall![1];

describe('CubeEngine', () => {
	it('plays an algorithm, then does nothing at all', () => {
		engine.play(parseAlg('R U2'));
		expect(onchange).toHaveBeenLastCalledWith(
			expect.objectContaining({ phase: 'playing', step: 0 })
		);
		vi.advanceTimersByTime(600);
		expect(engine.status.step).toBe(0);
		vi.advanceTimersByTime(200);
		expect(engine.status).toMatchObject({ step: 1, state: applyAlg(SOLVED, 'R') });
		vi.advanceTimersByTime(1000);
		expect(engine.status).toMatchObject({ phase: 'ended', state: applyAlg(SOLVED, 'R U2') });
		view.draw.mockClear();
		expect(vi.getTimerCount()).toBe(0);
		vi.advanceTimersByTime(5000);
		expect(view.draw).not.toHaveBeenCalled();
	});

	it('draws nothing while paused', () => {
		engine.play(parseAlg('R U'));
		vi.advanceTimersByTime(300);
		engine.pause();
		vi.advanceTimersByTime(50);
		view.draw.mockClear();
		vi.advanceTimersByTime(5000);
		expect(view.draw).not.toHaveBeenCalled();
		expect(engine.status).toMatchObject({ phase: 'paused', step: 0 });
		engine.resume();
		vi.advanceTimersByTime(600);
		expect(engine.status).toMatchObject({ phase: 'playing', step: 1 });
	});

	it('turns a layer once per drag, and stops what plays', () => {
		engine.play(parseAlg('F F F'));
		vi.advanceTimersByTime(100);
		// The middle of the picture is on the front, near its right side.
		pointer('pointerdown', 150, 160);
		pointer('pointermove', 145, 160);
		expect(onturn).not.toHaveBeenCalled();
		expect(engine.status.phase).toBe('playing');
		pointer('pointermove', 100, 160);
		pointer('pointermove', 60, 160);
		pointer('pointerup', 60, 160);
		expect(onturn).toHaveBeenCalledOnce();
		const { base } = onturn.mock.lastCall![0];
		expect('UED').toContain(base);
		expect(engine.status).toMatchObject({ phase: 'idle', turning: true });
		expect(engine.status.state).toBe(applyAlg(SOLVED, 'F'));
		vi.advanceTimersByTime(800);
		expect(engine.status.turning).toBe(false);
	});

	it('looks around when the drag starts beside the cube, and with the arrow keys', () => {
		engine.look('top');
		vi.advanceTimersByTime(20);
		const start = rotation();
		pointer('pointerdown', 5, 5);
		pointer('pointermove', 40, 5);
		pointer('pointerup', 40, 5);
		vi.advanceTimersByTime(20);
		expect(rotation().angleTo(start)).toBeCloseTo(35 * 0.009);
		expect(engine.status).toMatchObject({ turned: true, changed: false });
		expect(onturn).not.toHaveBeenCalled();
		engine.look('top');
		expect(engine.status.turned).toBe(false);

		const key = new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true });
		host.dispatchEvent(key);
		expect(key.defaultPrevented).toBe(true);
		vi.advanceTimersByTime(20);
		expect(rotation().angleTo(start)).toBeCloseTo(0.15);
		const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
		host.dispatchEvent(tab);
		expect(tab.defaultPrevented).toBe(false);
	});

	it('follows only the first finger', () => {
		pointer('pointerdown', 150, 160);
		pointer('pointerdown', 5, 5, { pointerId: 2 });
		pointer('pointermove', 100, 5, { pointerId: 2 });
		expect(engine.status).toMatchObject({ turned: false, turning: false });
		pointer('pointermove', 100, 160);
		expect(onturn).toHaveBeenCalledOnce();
	});

	it('pauses when the page is hidden, but finishes a scramble', () => {
		engine.play(parseAlg('R U'));
		hide(true);
		expect(engine.status.phase).toBe('paused');
		hide(false);
		expect(engine.status.phase).toBe('paused');
		engine.show(SOLVED);
		engine.play(parseAlg('R U F'), { fast: true, whole: true });
		hide(true);
		expect(engine.status).toMatchObject({ turning: false, state: applyAlg(SOLVED, 'R U F') });
	});

	it('keeps the position when the context is lost, and draws again when it is back', () => {
		engine.play(parseAlg('R U'));
		vi.advanceTimersByTime(800);
		const lost = new Event('webglcontextlost', { cancelable: true });
		canvas.dispatchEvent(lost);
		expect(lost.defaultPrevented).toBe(true);
		expect(onlost).toHaveBeenLastCalledWith(true);
		view.draw.mockClear();
		vi.advanceTimersByTime(3000);
		expect(view.draw).not.toHaveBeenCalled();
		canvas.dispatchEvent(new Event('webglcontextrestored'));
		expect(onlost).toHaveBeenLastCalledWith(false);
		expect(view.draw).toHaveBeenCalled();
		expect(engine.status).toMatchObject({ phase: 'paused', step: 1 });
		engine.resume();
		vi.advanceTimersByTime(800);
		expect(engine.status.phase).toBe('ended');
	});

	it('tells the drawing not to move when the visitor wants that, at the same pace', () => {
		engine.dispose();
		vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
		engine = new CubeEngine(host, canvas, view, {});
		engine.play(parseAlg('R U'));
		vi.advanceTimersByTime(600);
		expect(view.draw.mock.lastCall![2]).toBe(true);
		expect(engine.status.step).toBe(0);
		vi.advanceTimersByTime(200);
		expect(engine.status.step).toBe(1);
	});

	it('lets everything go', () => {
		engine.play(parseAlg('R'));
		engine.dispose();
		expect(view.dispose).toHaveBeenCalledOnce();
		view.draw.mockClear();
		vi.advanceTimersByTime(3000);
		pointer('pointerdown', 150, 160);
		pointer('pointermove', 100, 160);
		expect(view.draw).not.toHaveBeenCalled();
		expect(onturn).not.toHaveBeenCalled();
	});
});
