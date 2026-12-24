import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { applyAlg, invertAlg, isSolved, parseAlg, SOLVED } from '#lib/algs/cube.ts';
import { solution } from '#lib/algs/scramble.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import type { CubeEngine, CubeOptions } from '#lib/cube3d/engine.ts';
import { fakeContext, fakeSize, fakeView } from '../../../tests/mocks/cube-view.ts';
import Page from './+page.svelte';

const mocks = vi.hoisted(() => ({
	createView: vi.fn(),
	getScramble: vi.fn(),
	getSolution: vi.fn()
}));
vi.mock('#lib/cube3d/scene.ts', () => ({ createView: mocks.createView }));
let engine: CubeEngine;
let events: CubeOptions;
vi.mock('#lib/cube3d/engine.ts', async (original) => {
	const real = await original<typeof import('#lib/cube3d/engine.ts')>();
	return {
		...real,
		createCube: (options: CubeOptions) => {
			events = options;
			return (engine = real.createCube(options));
		}
	};
});
vi.mock('#lib/timer/scrambler.ts', () => ({ getScramble: mocks.getScramble }));
vi.mock('#lib/algs/case-scrambler.ts', () => ({ getSolution: mocks.getSolution }));
vi.mock('$app/state', () => ({ page: { route: { id: '/cube' }, data: {} } }));

const START = applyAlg(SOLVED, 'z2');
const SCRAMBLE = "R U F2 L' D";

beforeEach(() => {
	vi.useFakeTimers();
	toasts.items = [];
	fakeSize(300, 300);
	fakeContext();
	mocks.createView.mockReturnValue(fakeView());
	mocks.getScramble.mockResolvedValue(SCRAMBLE);
	mocks.getSolution.mockImplementation(async (state: string) => solution(state));
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** Enough frames for this much playing. */
async function play(ms: number) {
	for (let t = 0; t < ms; t += 100) await pass(100);
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => fireEvent.click(button(name));
/** What a finger does (drag.test.ts and the e2e tests have the finger itself). */
const turn = (token: string) =>
	act(() => {
		const [move] = parseAlg(token);
		engine.turn(move);
		events.onturn?.(move);
	});
const state = () => screen.getByTestId('cube').getAttribute('data-state')!;
const message = () => screen.getByRole('status').textContent;

async function open() {
	render(Page, { data: {}, params: {}, form: null } as never);
	await vi.waitFor(() => expect(screen.getByRole('img', { name: '3D cube' })).toBeTruthy());
}
async function scrambled() {
	await open();
	await press('Scramble');
	await play(1200);
	expect(state()).toBe(applyAlg(START, SCRAMBLE));
}

describe('/cube', () => {
	it('starts solved, with white on top and red on the right', async () => {
		await open();
		expect([state()[4], state()[13], state()[22]]).toEqual(['D', 'L', 'F']);
		expect(isSolved(state())).toBe(true);
		expect(button('Solve').disabled).toBe(true);
		expect(button('Undo turn').disabled).toBe(true);
	});

	it('is turned by hand', async () => {
		await open();
		await turn('U');
		await turn("R'");
		await play(800);
		expect(state()).toBe(applyAlg(START, "U R'"));
		expect(button('Undo turn').disabled).toBe(false);
	});

	it('shows the scramble it plays', async () => {
		await scrambled();
		expect(screen.getByTestId('played').textContent).toContain(SCRAMBLE);
		expect(message()).toBe('');
	});

	it('takes turns back until the scramble', async () => {
		await scrambled();
		await turn('U');
		await turn('F2');
		await press('Undo turn');
		await press('Undo turn');
		expect(button('Undo turn').disabled).toBe(true);
		await play(1000);
		expect(state()).toBe(applyAlg(START, SCRAMBLE));
	});

	it('says how many turns the visitor needed', async () => {
		await scrambled();
		const moves = invertAlg(SCRAMBLE).split(' ');
		for (const move of moves) {
			expect(message()).toBe('');
			await turn(move);
			await play(1000);
		}
		expect(message()).toBe('Solved in 5 turns.');
		await turn('U');
		expect(message()).toBe('');
		await press('Undo turn');
		await play(1000);
		expect(isSolved(state())).toBe(true);
		expect(message()).toBe('');
	});

	it('says nothing when the cube was never scrambled', async () => {
		await open();
		await turn('U');
		await turn("U'");
		await play(1000);
		expect(isSolved(state())).toBe(true);
		expect(message()).toBe('');
	});

	it('solves the cube, with a pause on the way', async () => {
		await scrambled();
		await press('Solve');
		await vi.waitFor(() => expect(button('Pause')).toBeTruthy());
		expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
		await play(1000);
		await press('Pause');
		const paused = state();
		await play(1000);
		expect(state()).toBe(paused);
		await press('Resume');
		await play(22 * 1100);
		expect(isSolved(state())).toBe(true);
		expect(button('Solve').disabled).toBe(true);
		expect(message()).toBe('');
	});

	it('stops solving when a layer is turned', async () => {
		await scrambled();
		await press('Solve');
		await vi.waitFor(() => expect(button('Pause')).toBeTruthy());
		await play(300);
		await turn('U');
		await play(3000);
		expect(button('Solve').disabled).toBe(false);
		expect(screen.queryByTestId('played')).toBeNull();
	});

	it('throws a solution away when the cube was turned meanwhile', async () => {
		await scrambled();
		let answer = (_: string) => {};
		mocks.getSolution.mockReturnValue(new Promise<string>((resolve) => (answer = resolve)));
		await press('Solve');
		await turn('U');
		await act(() => answer('R'));
		await play(3000);
		expect(state()).toBe(applyAlg(START, `${SCRAMBLE} U`));
	});

	it('is solved and forgets the scramble after Reset', async () => {
		await scrambled();
		await turn('U');
		await press('Reset cube');
		expect(state()).toBe(START);
		expect(screen.queryByTestId('played')).toBeNull();
		expect(button('Undo turn').disabled).toBe(true);
	});

	it('reports a scramble that cannot be made', async () => {
		mocks.getScramble.mockRejectedValue(new Error('no worker'));
		await open();
		await press('Scramble');
		await vi.waitFor(() => expect(toasts.items.map((t) => t.kind)).toEqual(['error']));
		expect(button('Scramble').disabled).toBe(false);
	});

	it('has a message and no controls without WebGL', async () => {
		vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
		render(Page, { data: {}, params: {}, form: null } as never);
		await vi.waitFor(() => expect(screen.getByText(/cannot show the 3D cube/)).toBeTruthy());
		expect(screen.queryByRole('button')).toBeNull();
	});
});
