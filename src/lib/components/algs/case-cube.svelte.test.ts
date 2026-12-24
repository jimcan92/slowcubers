import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { stateBefore } from '#lib/algs/cube.ts';
import { findCase } from '#lib/algs/sets.ts';
import { fakeContext, fakeSize, fakeView } from '../../../../tests/mocks/cube-view.ts';
import CaseDialog from './CaseDialog.svelte';

const scene = vi.hoisted(() => ({ createView: vi.fn() }));
vi.mock('#lib/cube3d/scene.ts', () => scene);

const shown = findCase('pll-t')!;
let view: ReturnType<typeof fakeView>;
let loseContext: ReturnType<typeof fakeContext>;

beforeEach(() => {
	vi.useFakeTimers();
	fakeSize(300, 300);
	loseContext = fakeContext();
	view = fakeView();
	scene.createView.mockReset().mockReturnValue(view);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const rows = () => within(screen.getByRole('list')).getAllByRole('listitem');
const state = () => screen.getByTestId('cube').getAttribute('data-state');
const current = () => {
	const all = [...document.querySelectorAll('[aria-current="step"]')];
	expect(all.length).toBeLessThan(2);
	return all[0]?.textContent?.trim();
};

async function open(of = shown) {
	const page = render(CaseDialog, { case: of });
	await vi.waitFor(() => expect(screen.getByRole('img').tagName).toBe('CANVAS'));
	return page;
}

describe('the cube of a case', () => {
	it('shows the case and has a Play button for every algorithm', async () => {
		await open();
		expect(screen.getByRole('img', { name: 'T perm' }).tagName).toBe('CANVAS');
		expect(state()).toBe(stateBefore(shown.algs[0]));
		expect(screen.getAllByRole('button', { name: /^Play algorithm/ })).toHaveLength(
			shown.algs.length
		);
		expect(rows().map((r) => r.textContent?.trim())).toEqual(shown.algs);
	});

	it('highlights every move in order while it plays', async () => {
		await open();
		const seen: string[] = [];
		await press('Play algorithm 1');
		while (current() && seen.length < 60) {
			const move = current()!;
			seen.push(move);
			expect(rows()[0].querySelector('[aria-current="step"]')).toBeTruthy();
			for (let i = 0; i < 12 && current() === move; i++) await pass(100);
		}
		expect(seen).toEqual(shown.algs[0].split(' '));
		expect(state()).toMatch(/^(.)\1{8}(.)\2{8}(.)\3{8}(.)\4{8}(.)\5{8}(.)\6{8}$/);
		await press('Play algorithm 1 again');
		expect(state()).toBe(stateBefore(shown.algs[0]));
		expect(current()).toBe(seen[0]);
	});

	it('pauses and goes on from the same move', async () => {
		await open();
		await press('Play algorithm 1');
		await pass(900);
		const move = current();
		await press('Pause algorithm 1');
		await pass(3000);
		expect(current()).toBe(move);
		await press('Play algorithm 1');
		expect(current()).toBe(move);
		await pass(700);
		expect(current()).not.toBe(move);
	});

	it('stops one algorithm when another plays', async () => {
		await open();
		await press('Play algorithm 1');
		await pass(900);
		await press('Play algorithm 2');
		expect(button('Play algorithm 1')).toBeTruthy();
		expect(button('Pause algorithm 2')).toBeTruthy();
		expect(state()).toBe(stateBefore(shown.algs[1]));
		expect(rows()[1].querySelector('[aria-current="step"]')).toBeTruthy();
	});

	it('goes back to the start position with Reset', async () => {
		await open();
		const reset = button('Reset cube');
		expect(reset.className).toContain('invisible');
		await press('Play algorithm 2');
		await pass(900);
		expect(reset.className).not.toContain('invisible');
		await press('Reset cube');
		expect(state()).toBe(stateBefore(shown.algs[1]));
		expect(current()).toBeUndefined();
		expect(reset.className).toContain('invisible');
		expect(document.activeElement).toBe(screen.getByTestId('cube'));
	});

	it('keeps grey what does not matter in the step', async () => {
		await open(findCase('oll-27'));
		const paints = view.paint.mock.lastCall![0];
		expect(paints.filter((p) => p === 'other')).toHaveLength(12);
		expect(paints.filter((p) => p === 'U')).toHaveLength(9);
	});

	it('lets the cube go when the dialog closes', async () => {
		await open();
		await press('Play algorithm 1');
		await press('Close');
		expect(view.dispose).toHaveBeenCalledOnce();
		view.draw.mockClear();
		await pass(3000);
		expect(view.draw).not.toHaveBeenCalled();
	});

	it('lets the context go when it closes before the cube is there', async () => {
		const { unmount } = render(CaseDialog, { case: shown });
		unmount();
		expect(loseContext).toHaveBeenCalledOnce();
		await pass(100);
		await vi.dynamicImportSettled();
		expect(scene.createView).not.toHaveBeenCalled();
	});
});

describe('without a cube', () => {
	async function expectPicture() {
		await vi.waitFor(() => expect(screen.queryByRole('button', { name: /algorithm/ })).toBeNull());
		expect(screen.getByRole('img', { name: 'T perm' }).tagName).toBe('svg');
		expect(rows().map((r) => r.textContent?.trim())).toEqual(shown.algs);
		expect(screen.getByText('This browser cannot show the 3D cube.')).toBeTruthy();
	}

	it('shows the picture when the browser has no WebGL', async () => {
		vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
		render(CaseDialog, { case: shown });
		await expectPicture();
		expect(scene.createView).not.toHaveBeenCalled();
	});

	it('shows the picture when drawing cannot start', async () => {
		scene.createView.mockImplementation(() => {
			throw new Error('no shaders');
		});
		render(CaseDialog, { case: shown });
		await expectPicture();
		expect(loseContext).toHaveBeenCalledOnce();
	});

	it('shows the picture until a lost context is back', async () => {
		await open();
		const canvas = screen.getByRole('img');
		await act(() => void canvas.dispatchEvent(new Event('webglcontextlost')));
		expect(screen.getByRole('img', { name: 'T perm' }).tagName).toBe('svg');
		await act(() => void canvas.dispatchEvent(new Event('webglcontextrestored')));
		expect(screen.getByRole('img', { name: 'T perm' })).toBe(canvas);
	});
});
