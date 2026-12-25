import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { flushSync, tick } from 'svelte';
import { openPracticeDb } from '#lib/algs/practice-db.ts';
import { findCase } from '#lib/algs/sets.ts';
import { trail } from '#lib/components/page-bar.ts';
import { practice } from '#lib/states/practice.svelte.ts';
import { timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import { ui } from '#lib/states/ui.svelte.ts';
import Practice from './+page.svelte';

const page = vi.hoisted(() => ({
	url: new URL('https://cubers.test/practice'),
	route: {},
	data: {}
}));
vi.mock('$app/state', () => ({ page }));
const { goto, pushState, scramble, prefetch } = vi.hoisted(() => ({
	goto: vi.fn(),
	pushState: vi.fn(),
	scramble: vi.fn(),
	prefetch: vi.fn()
}));
vi.mock('$app/navigation', () => ({ goto, pushState }));
vi.mock('#lib/algs/case-scrambler.ts', () => ({
	getCaseScramble: scramble,
	prefetchCaseScramble: prefetch
}));

const KEY = 'slowcubers:practice';
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
const user = userEvent.setup();
let made = 0;

async function open(search = '') {
	page.url = new URL(`https://cubers.test/practice${search}`);
	render(Practice, { data: {}, params: {}, form: null } as never);
	await vi.waitFor(() => expect(screen.getByTestId('scramble')).toBeTruthy());
}

/** Hold and release Space, then stop with another key. No hold time (see beforeEach). */
async function solve() {
	const space = { code: 'Space', key: ' ' };
	fireEvent.keyDown(window, space);
	await vi.waitFor(() =>
		expect(screen.getByTestId('phase-label').textContent).toContain('Release to start')
	);
	fireEvent.keyUp(window, space);
	flushSync();
	expect(ui.focus).toBe(true);
	// A solve without a time can have no penalty.
	await new Promise((r) => setTimeout(r, 5));
	fireEvent.keyDown(window, { code: 'KeyS', key: 's' });
	await tick();
}

/** The timer ignores presses until the stop is over (see STOP_MS in TimerPad). */
async function letGo() {
	fireEvent.keyUp(window, { code: 'KeyS', key: 's' });
	await new Promise((r) => setTimeout(r, 200));
}

/** Opens the menu of the scramble and picks an item. */
async function pick(item: string) {
	await user.click(screen.getByTestId('scramble'));
	await user.click(screen.getByRole('button', { name: item }));
}

const panel = () => screen.getByTestId('case');
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const actions = () => screen.findByRole('group', { name: 'Last solve' });
const count = () => text(screen.getByTestId('practice-stats').children[0]);

beforeEach(async () => {
	localStorage.clear();
	toasts.items = [];
	goto.mockReset();
	prefetch.mockReset();
	scramble.mockReset().mockImplementation(async (id: string) => `${id} #${++made}`);
	timer.settings = { ...timer.settings, holdMs: 0, sound: false };
	await practice.setAccount(null);
});
afterEach(async () => {
	cleanup();
	vi.restoreAllMocks();
	for (const s of practice.solves) await practice.remove(s.id);
});

describe('/practice', () => {
	it('opens the set of the link and remembers it', async () => {
		await open('?set=pll');
		expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Set' }).value).toBe('pll');
		expect(screen.getByRole('button', { name: '21 of 21 cases' })).toBeTruthy();
		expect(scramble.mock.calls[0][0]).toMatch(/^pll-/);
		expect(saved().set).toBe('pll');
		cleanup();
		await open();
		expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Set' }).value).toBe('pll');
	});

	it('takes the place of its own entry when the address has no set', async () => {
		const replaced = vi.spyOn(trail, 'replace').mockImplementation(() => {});
		await open();
		await user.selectOptions(screen.getByRole('combobox', { name: 'Set' }), 'f2l');
		expect(goto).toHaveBeenLastCalledWith('/practice?set=f2l', { reset: false, replace: true });
		expect(replaced).toHaveBeenCalledOnce();
		cleanup();
		await open('?set=oll');
		await user.selectOptions(screen.getByRole('combobox', { name: 'Set' }), 'f2l');
		expect(goto).toHaveBeenLastCalledWith('/practice?set=f2l', { reset: false, replace: false });
		expect(replaced).toHaveBeenCalledOnce();
	});

	it('gives Space back to the timer after a tap on a button, a link or a menu', async () => {
		await open();
		const menu = document.body.appendChild(document.createElement('summary'));
		menu.tabIndex = 0;
		menu.focus();
		expect(document.activeElement).toBe(menu);
		fireEvent.click(menu, { detail: 1 });
		expect(document.activeElement).not.toBe(menu);
		menu.remove();
	});

	it('back during a solve on a touch screen stops and saves it', async () => {
		const coarse = matchMedia;
		vi.stubGlobal('matchMedia', (query: string) =>
			query === '(pointer: coarse)' ? { matches: true } : coarse(query)
		);
		await open('?case=pll-t');
		vi.unstubAllGlobals();
		const pad = document.querySelector('[data-phase]')!;
		const finger = { pointerType: 'touch', pointerId: 1, isPrimary: true };
		fireEvent.pointerDown(pad, finger);
		await vi.waitFor(() =>
			expect(screen.getByTestId('phase-label').textContent).toContain('Release to start')
		);
		expect(pushState).not.toHaveBeenCalled();
		fireEvent.pointerUp(pad, finger);
		expect(pushState).toHaveBeenCalledOnce();
		await new Promise((r) => setTimeout(r, 5));
		fireEvent.popState(window);
		await tick();
		expect(pad.getAttribute('data-phase')).toBe('stopped');
		await vi.waitFor(() => expect(practice.solves).toHaveLength(1));
	});

	it('gives up a hold when its scramble goes away', async () => {
		await open('?case=pll-t');
		fireEvent.keyDown(window, { code: 'Space', key: ' ' });
		await vi.waitFor(() =>
			expect(screen.getByTestId('phase-label').textContent).toContain('Release to start')
		);
		expect(ui.focus).toBe(true);
		// What going back to another set does to the page.
		scramble.mockImplementation(() => new Promise(() => {}));
		screen.getByRole('button', { name: 'New scramble', hidden: true }).click();
		await tick();
		expect(ui.focus).toBe(false);
		fireEvent.keyUp(window, { code: 'Space', key: ' ' });
		await tick();
		expect(screen.getByTestId('time').textContent?.trim()).toBe('0.00');
		expect(document.querySelector('[data-phase]')?.getAttribute('data-phase')).toBe('idle');
	});

	it('says when the last solve is gone from this browser', async () => {
		await open('?case=pll-t');
		await solve();
		const group = within(await actions());
		const db = openPracticeDb(null);
		await db.solves.clear();
		db.close();
		await user.click(group.getByRole('button', { name: '+2' }));
		await vi.waitFor(() =>
			expect(toasts.items.map((t) => t.message)).toEqual([
				'Could not save the change in this browser.'
			])
		);
		expect(count()).toBe('Count 0');
	});

	it('keeps the cases that another tab picked meanwhile', async () => {
		await open('?set=pll2');
		const other = { set: 'f2l', picks: { f2l: ['f2l-1'] } };
		localStorage.setItem(KEY, JSON.stringify(other));
		await user.click(screen.getByRole('button', { name: '6 of 6 cases' }));
		await user.click(screen.getByRole('checkbox', { name: 'H perm' }));
		await user.click(screen.getByRole('button', { name: 'Done' }));
		expect(saved().picks.f2l).toEqual(['f2l-1']);
		expect(saved().picks.pll2).toHaveLength(5);
		expect(saved().set).toBe('pll2');
	});

	it('says how to hold the cube, and what to do for F2L', async () => {
		await open('?set=oll');
		expect(text(panel())).toBe('Scramble with your last-layer colour on top.');
		cleanup();
		await open('?set=f2l');
		expect(text(panel())).toBe(
			'Scramble with your last-layer colour on top. Solve the pair in the front right slot.'
		);
	});

	it('practises one case, and leaves the saved choice alone', async () => {
		localStorage.setItem(KEY, JSON.stringify({ set: 'oll', picks: { pll: ['pll-ua'] } }));
		const before = saved();
		await open('?case=pll-t');
		expect(screen.getByRole('button', { name: 'Only T perm' })).toBeTruthy();
		await solve();
		await actions();
		await letGo();
		await solve();
		expect(new Set(scramble.mock.calls.flat())).toEqual(new Set(['pll-t']));
		expect(saved()).toEqual(before);
	});

	it('hides the case until it is asked for, and again for the next scramble', async () => {
		await open('?case=pll-t');
		expect(screen.queryByText('T perm')).toBeNull();
		await user.click(screen.getByRole('button', { name: 'Show case' }));
		expect(text(panel())).toContain(`T perm ${findCase('pll-t')!.algs[0]}`);
		await pick('New scramble');
		await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Show case' })).toBeTruthy());
		expect(text(panel())).toMatch(/^Scramble with/);
	});

	it('does not draw the scramble', async () => {
		await open();
		await pick('Show larger');
		const dialog = screen.getByRole('dialog', { name: 'Scramble' });
		expect(text(dialog)).toContain('#');
		expect(dialog.querySelector('[class*="h-[45dvh]"]')).toBeNull();
	});

	it('does not offer the previous scramble', async () => {
		await open();
		expect(screen.getByRole('button', { name: 'Copy scramble' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Previous scramble' })).toBeNull();
	});

	it('saves the solve with its case and scramble, apart from the solves of the timer', async () => {
		const addSolve = vi.spyOn(timer, 'addSolve');
		await open('?set=pll');
		const [caseId] = scramble.mock.calls[0];
		const shown = text(screen.getByTestId('scramble'));
		await solve();
		await actions();
		expect(ui.focus).toBe(false);
		expect(practice.solves).toHaveLength(1);
		expect(practice.solves[0]).toMatchObject({ caseId, scramble: shown, penalty: 'none' });
		expect(addSolve).not.toHaveBeenCalled();
		expect(text(panel())).toContain(`Last: ${findCase(caseId)!.name}`);
		// The next case was drawn during the solve, and is the one shown now.
		expect(prefetch.mock.calls[0][0]).toBe(scramble.mock.calls[1][0]);

		await user.click(within(panel()).getByRole('button'));
		expect(screen.getByRole('dialog', { name: findCase(caseId)!.name })).toBeTruthy();
	});

	it('changes, deletes and restores the last solve', async () => {
		await open('?case=pll-t');
		await solve();
		const group = within(await actions());
		await user.click(group.getByRole('button', { name: '+2' }));
		await vi.waitFor(() => expect(practice.solves[0].penalty).toBe('plus2'));
		await vi.waitFor(() => expect(screen.getByTestId('time').textContent).toContain('+'));
		await user.click(group.getByRole('button', { name: 'Delete' }));
		expect(count()).toBe('Count 1');
		await user.click(screen.getByRole('button', { name: 'Delete solve' }));
		await vi.waitFor(() => expect(count()).toBe('Count 0'));
		expect(screen.queryByRole('group', { name: 'Last solve' })).toBeNull();
		toasts.items[0].action!.run();
		await actions();
		expect(count()).toBe('Count 1');
	});

	it('counts the picked cases only', async () => {
		await practice.add('pll-t', { timeMs: 2000, penalty: 'none' }, 'R');
		await practice.add('pll-ua', { timeMs: 3000, penalty: 'none' }, 'R');
		await practice.add('oll-1', { timeMs: 1000, penalty: 'none' }, 'R');
		await open('?set=pll');
		expect([...screen.getByTestId('practice-stats').children].map(text)).toEqual([
			'Count 2',
			'Best 2.00',
			'Mean 2.50',
			'Ao5 –'
		]);
		cleanup();
		await open('?case=pll-t');
		expect(count()).toBe('Count 1');
	});

	it('saves the picked cases, and drops a scramble for one that is not picked any more', async () => {
		let late = (_: string) => {};
		await open('?set=pll2');
		scramble.mockImplementationOnce(() => new Promise<string>((r) => (late = r)));
		await pick('New scramble');
		const dropped = scramble.mock.lastCall![0];
		const kept = dropped === 'pll2-h' ? 'pll2-z' : 'pll2-h';
		await user.click(screen.getByRole('button', { name: '6 of 6 cases' }));
		const dialog = within(screen.getByRole('dialog', { name: '2-look PLL cases to practice' }));
		await user.click(dialog.getByRole('button', { name: 'None' }));
		await user.click(dialog.getByRole('checkbox', { name: findCase(kept)!.name }));
		await user.click(dialog.getByRole('button', { name: 'Done' }));
		expect(saved().picks).toEqual({ pll2: [kept] });
		expect(screen.getByRole('button', { name: '1 of 6 cases' })).toBeTruthy();
		late('too late');
		await tick();
		await vi.waitFor(() => expect(text(screen.getByTestId('scramble'))).toContain(kept));
	});

	it('goes on when the solve cannot be saved', async () => {
		vi.spyOn(practice, 'add').mockRejectedValue(new Error('blocked'));
		await open('?case=pll-t');
		await solve();
		await vi.waitFor(() =>
			expect(toasts.items.map((t) => t.message)).toEqual([
				'Could not save the solve in this browser.'
			])
		);
		expect(text(panel())).toContain('Last: T perm');
		expect(screen.queryByRole('group', { name: 'Last solve' })).toBeNull();
		await vi.waitFor(() => expect(screen.getByTestId('scramble')).toBeTruthy());
		await letGo();
		await solve();
	});
});
