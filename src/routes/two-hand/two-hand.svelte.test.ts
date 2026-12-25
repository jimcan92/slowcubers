import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { tick } from 'svelte';
import { timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import { ui } from '#lib/states/ui.svelte.ts';
import { leaveSideways } from '#lib/utils/sideways.ts';
import TwoHand from './+page.svelte';

const { getScramble, prefetchScramble, pushState } = vi.hoisted(() => ({
	getScramble: vi.fn<() => Promise<string>>(),
	prefetchScramble: vi.fn(),
	pushState: vi.fn()
}));
vi.mock('$app/navigation', () => ({ pushState }));
vi.mock('#lib/timer/scrambler.ts', () => ({
	getScramble,
	prefetchScramble,
	drawScramble: async () => '<svg xmlns="http://www.w3.org/2000/svg"/>'
}));

const user = userEvent.setup();
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const shown = () => text(document.querySelector('summary')!);
const phase = () => document.querySelector('[data-phase]')?.getAttribute('data-phase');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function touch(type: 'pointerDown' | 'pointerUp', id: number) {
	const target = document.querySelector(`[data-hand="${id === 1 ? 'left' : 'right'}"]`)!;
	const x = id === 1 ? 10 : 700;
	const init = { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: 5 };
	fireEvent[type](target, init);
}
async function start() {
	touch('pointerDown', 1);
	touch('pointerDown', 2);
	await vi.waitFor(() => expect(phase()).toBe('ready'));
	touch('pointerUp', 1);
	touch('pointerUp', 2);
	await tick();
	expect(phase()).toBe('running');
}
async function solve() {
	await start();
	await wait(20);
	touch('pointerDown', 1);
	touch('pointerDown', 2);
	touch('pointerUp', 1);
	touch('pointerUp', 2);
	await tick();
	expect(phase()).toBe('stopped');
}

beforeEach(async () => {
	(window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({
		width: 780,
		height: 390
	});
	let made = 0;
	getScramble.mockReset().mockImplementation(async () => `S${++made}`);
	prefetchScramble.mockReset();
	pushState.mockReset();
	toasts.items = [];
	await timer.setAccount(null);
	timer.settings = { ...timer.settings, holdMs: 0, sound: false, inspection: false };
	render(TwoHand, { data: {}, params: {}, form: null } as never);
	await vi.waitFor(() => expect(shown()).toBe('S1'));
});
afterEach(async () => {
	cleanup();
	await leaveSideways();
	await timer.selectEvent('333');
	for (const s of timer.solves) await timer.remove(s.clientId);
	Reflect.deleteProperty(document, 'fullscreenElement');
});

describe('/two-hand', () => {
	it('saves solves like the timer, each with its scramble', async () => {
		await timer.addSolve({ timeMs: 60_000, penalty: 'none', inspectionMs: null }, 'R');
		await solve();
		expect(prefetchScramble).toHaveBeenCalledWith('333');
		await vi.waitFor(() => expect(timer.last).toMatchObject({ scramble: 'S1', source: 'timer' }));
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await vi.waitFor(() => expect(text(screen.getByTestId('records'))).toBe('PB single'));
		await wait(200);
		await solve();
		await vi.waitFor(() => expect(timer.solves).toHaveLength(3));
		expect(timer.last?.scramble).toBe('S2');
	});

	it('gives the last solve a penalty and deletes it, with a way back', async () => {
		await timer.addSolve({ timeMs: 10_000, penalty: 'none', inspectionMs: null }, 'R');
		const last = within(await screen.findByRole('group', { name: 'Last solve' }));
		await user.click(last.getByRole('button', { name: '+2' }));
		await vi.waitFor(() => expect(timer.last?.penalty).toBe('plus2'));
		await user.click(last.getByRole('button', { name: 'Delete' }));
		await user.click(screen.getByRole('button', { name: 'Delete solve' }));
		await vi.waitFor(() => expect(timer.solves).toHaveLength(0));
		expect(toasts.items.at(-1)?.action?.label).toBe('Undo');
	});

	it('shows Ao5 and Ao12', async () => {
		for (let i = 1; i <= 5; i++)
			await timer.addSolve({ timeMs: i * 1000, penalty: 'none', inspectionMs: null }, 'R');
		await tick();
		const values = [...document.querySelectorAll('dl > div')].map(text);
		expect(values).toEqual([expect.stringMatching(/^Ao5 3\.00/), 'Ao12 –']);
	});

	it('has the menu of the scramble', async () => {
		await user.click(document.querySelector('summary')!);
		await user.click(screen.getByRole('button', { name: 'New scramble' }));
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await user.click(document.querySelector('summary')!);
		await user.click(screen.getByRole('button', { name: 'Previous scramble' }));
		expect(shown()).toBe('S1');
	});

	it('Back stops a solve and saves it', async () => {
		await start();
		expect(ui.focus).toBe(true);
		expect(pushState).toHaveBeenCalledOnce();
		await wait(5);
		fireEvent.popState(window);
		await tick();
		expect(phase()).toBe('stopped');
		expect(ui.focus).toBe(false);
		await vi.waitFor(() => expect(timer.solves).toHaveLength(1));
	});

	it('losing full screen is Back too: it stops a solve, or closes the page', async () => {
		const closed = vi.fn((e: Event) => e.preventDefault());
		screen.getByRole('link', { name: 'Close two-hand timer' }).addEventListener('click', closed);
		const change = async (element: Element | null) => {
			Object.defineProperty(document, 'fullscreenElement', { value: element, configurable: true });
			fireEvent(document, new Event('fullscreenchange'));
			await tick();
		};
		await change(document.body);
		await start();
		await change(null);
		expect(phase()).toBe('stopped');
		expect(closed).not.toHaveBeenCalled();
		await change(document.body);
		expect(closed).not.toHaveBeenCalled();
		await change(null);
		expect(closed).toHaveBeenCalledOnce();
	});

	describe('the session', () => {
		const dialog = (name = 'Session') => screen.queryByRole('dialog', { name });
		const add = (timeMs: number) =>
			timer.addSolve({ timeMs, penalty: 'none', inspectionMs: null }, 'R');
		const open = () => user.click(screen.getByRole('button', { name: 'Session and solves' }));

		it('shows the solves, newest first, and leads to the stats', async () => {
			await add(10_000);
			await add(11_000);
			await open();
			const names = [...screen.getByTestId('recent-solves').querySelectorAll('button')].map((b) =>
				b.getAttribute('aria-label')
			);
			expect(names).toEqual([
				expect.stringMatching(/^Solve 2: 11\.00/),
				expect.stringMatching(/^Solve 1: 10\.00/)
			]);
			expect(screen.getByRole('link', { name: 'View stats' }).getAttribute('href')).toBe('/stats');
		});

		it('gives way to the Undo of a solve deleted in it', async () => {
			await add(10_000);
			await open();
			await user.click(screen.getByRole('button', { name: /^Solve 1:/ }));
			await user.click(within(dialog('Solve 1')!).getByRole('button', { name: 'Delete' }));
			await user.click(screen.getByRole('button', { name: 'Cancel' }));
			expect(dialog('Solve 1')).not.toBeNull();
			await user.click(within(dialog('Solve 1')!).getByRole('button', { name: 'Delete' }));
			await user.click(screen.getByRole('button', { name: 'Delete solve' }));
			await vi.waitFor(() => expect(toasts.items.at(-1)?.action?.label).toBe('Undo'));
			await vi.waitFor(() => expect(dialog()).toBeNull());
			// Open again while that toast is still there.
			await open();
			expect(dialog()).not.toBeNull();
		});

		it('Back out of full screen closes one dialog at a time, and then the page', async () => {
			const closed = vi.fn((e: Event) => e.preventDefault());
			screen.getByRole('link', { name: 'Close two-hand timer' }).addEventListener('click', closed);
			const back = async () => {
				fireEvent(document, new Event('fullscreenchange'));
				await wait(0);
			};
			await add(10_000);
			await open();
			await user.click(screen.getByRole('button', { name: /^Solve 1:/ }));
			await back();
			expect(dialog('Solve 1')).toBeNull();
			expect(dialog()).not.toBeNull();
			await back();
			expect(dialog()).toBeNull();
			expect(closed).not.toHaveBeenCalled();
			await back();
			expect(closed).toHaveBeenCalledOnce();
		});
	});

	it('switches to another event and saves its solves there', async () => {
		await user.selectOptions(screen.getByRole('combobox', { name: 'Event' }), '444');
		await vi.waitFor(() => expect(timer.eventId).toBe('444'));
		await vi.waitFor(() => expect(getScramble).toHaveBeenLastCalledWith('444'));
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await solve();
		await vi.waitFor(() => expect(timer.last).toMatchObject({ eventId: '444', scramble: 'S2' }));
		await timer.remove(timer.last!.clientId);
	});

	it('says that fewest moves does not fit, with a way back', async () => {
		await timer.selectEvent('333fm');
		await tick();
		expect(phase()).toBeUndefined();
		expect(screen.getByText(/^Fewest moves has no time/)).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Back to the timer' }).getAttribute('href')).toBe('/');
		await user.selectOptions(screen.getByRole('combobox', { name: 'Event' }), '333');
		await vi.waitFor(() => expect(phase()).toBe('idle'));
	});
});
