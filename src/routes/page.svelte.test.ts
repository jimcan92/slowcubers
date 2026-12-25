import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { tick } from 'svelte';
import { timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import Timer from './+page.svelte';

const { getScramble, pushState } = vi.hoisted(() => ({
	getScramble: vi.fn<() => Promise<string>>(),
	pushState: vi.fn()
}));
vi.mock('$app/navigation', () => ({ pushState }));
vi.mock('#lib/timer/scrambler.ts', () => ({
	getScramble,
	prefetchScramble: vi.fn(),
	drawScramble: async () => '<svg xmlns="http://www.w3.org/2000/svg"/>'
}));

const user = userEvent.setup();
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const shown = () => text(document.querySelector('summary[data-testid^="scramble"]')!);
const item = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

async function pick(name: string) {
	await user.click(document.querySelector('summary[data-testid^="scramble"]')!);
	await user.click(item(name));
}

async function solve() {
	const space = { code: 'Space', key: ' ' };
	fireEvent.keyDown(window, space);
	await vi.waitFor(() =>
		expect(screen.getByTestId('phase-label').textContent).toContain('Release to start')
	);
	fireEvent.keyUp(window, space);
	fireEvent.keyDown(window, { code: 'KeyS', key: 's' });
	await tick();
}

beforeEach(async () => {
	(window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({
		width: 390,
		height: 780
	});
	let made = 0;
	getScramble.mockReset().mockImplementation(async () => `S${++made}`);
	toasts.items = [];
	timer.settings = { ...timer.settings, holdMs: 0, sound: false, inspection: false };
	await timer.setAccount(null);
	render(Timer, { data: {}, params: {}, form: null } as never);
	await vi.waitFor(() => expect(shown()).toBe('S1'));
});
afterEach(async () => {
	cleanup();
	await timer.selectEvent('333');
	for (const s of timer.solves) await timer.remove(s.clientId);
});

describe('deleting the last solve', () => {
	const asking = () => screen.queryByRole('dialog', { name: 'Delete this solve?' });
	const press = {
		'the button': () => user.click(item('Delete')),
		'Alt+Z': async () => {
			fireEvent.keyDown(window, { code: 'KeyZ', key: 'z', altKey: true });
			await tick();
		}
	};

	it.each(Object.entries(press))('asks first, with %s', async (_, ask) => {
		await timer.addSolve({ timeMs: 10_000, penalty: 'none', inspectionMs: null }, 'R');
		await tick();
		await ask();
		expect(text(asking()!)).toContain('10.00 will be removed');
		await user.click(item('Cancel'));
		expect(asking()).toBeNull();
		expect(timer.solves).toHaveLength(1);

		await ask();
		await user.click(item('Delete solve'));
		await vi.waitFor(() => expect(timer.solves).toHaveLength(0));
		expect(asking()).toBeNull();
		expect(toasts.items.at(-1)?.action?.label).toBe('Undo');
	});
});

describe('the scramble of the timer', () => {
	it('goes back through the skipped ones, however they were skipped', async () => {
		expect(item('Previous scramble').disabled).toBe(true);
		await pick('New scramble');
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		fireEvent.keyDown(window, { code: 'KeyN', key: 'n', altKey: true });
		await vi.waitFor(() => expect(shown()).toBe('S3'));
		await pick('Previous scramble');
		expect(shown()).toBe('S2');
		await pick('Previous scramble');
		expect(shown()).toBe('S1');
		expect(item('Previous scramble').disabled).toBe(true);
	});

	it('never brings back a solved one, or one from before a solve', async () => {
		await pick('New scramble');
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await solve();
		await vi.waitFor(() => expect(shown()).toBe('S3'));
		await vi.waitFor(() => expect(timer.last?.scramble).toBe('S2'));
		expect(item('Previous scramble').disabled).toBe(true);
	});

	it('starts again with another event', async () => {
		await pick('New scramble');
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await timer.selectEvent('222');
		await vi.waitFor(() => expect(shown()).toBe('S3'));
		expect(item('Previous scramble').disabled).toBe(true);
	});

	it('goes back while the next one is made, which is then dropped', async () => {
		let late = (_: string) => {};
		getScramble.mockImplementationOnce(() => new Promise((r) => (late = r)));
		await pick('New scramble');
		expect(shown()).toBe('Generating scramble…');
		await pick('Previous scramble');
		expect(shown()).toBe('S1');
		late('too late');
		await tick();
		expect(shown()).toBe('S1');
	});

	it('can be asked for again after a failure', async () => {
		getScramble.mockRejectedValueOnce(new Error('worker'));
		await pick('New scramble');
		await vi.waitFor(() => expect(shown()).toBe('No scramble'));
		expect(toasts.items.map((t) => t.kind)).toEqual(['error']);
		await pick('New scramble');
		await vi.waitFor(() => expect(shown()).toBe('S2'));
	});
});

it('back during a solve on a touch screen stops and saves it', async () => {
	cleanup();
	pushState.mockReset();
	const coarse = matchMedia;
	vi.stubGlobal('matchMedia', (query: string) =>
		query === '(pointer: coarse)' ? { matches: true } : coarse(query)
	);
	render(Timer, { data: {}, params: {}, form: null } as never);
	vi.unstubAllGlobals();
	await vi.waitFor(() => expect(document.querySelector('summary')).toBeTruthy());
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
	await vi.waitFor(() => expect(timer.solves).toHaveLength(1));
});

describe('the shortcuts for penalties', () => {
	const alt = (digit: number) =>
		fireEvent.keyDown(window, { code: `Digit${digit}`, key: String(digit), altKey: true });
	const none = { inspectionMs: null, penalty: 'none' } as const;
	const settle = () => new Promise((r) => setTimeout(r, 50));

	it('leave a DNF without a time alone', async () => {
		await timer.addSolve({ ...none, timeMs: 0, penalty: 'dnf' }, 'R');
		for (const digit of [1, 2]) {
			alt(digit);
			await settle();
			expect(timer.last?.penalty).toBe('dnf');
		}
		expect(timer.stats.single.best).toBeNull();
	});

	it('give FMC no +2', async () => {
		await timer.selectEvent('333fm');
		await timer.addSolve({ ...none, timeMs: 2800 }, 'R', 'manual');
		alt(2);
		await settle();
		expect(timer.last?.penalty).toBe('none');
		alt(3);
		await vi.waitFor(() => expect(timer.last?.penalty).toBe('dnf'));
		await timer.remove(timer.last!.clientId);
	});
});

it('phones show the best, Ao5, Ao12 and Ao100, which opens its solves', async () => {
	const stats = () => within(screen.getByTestId('quick-stats')).getAllByRole('button');
	expect(stats().map(text)).toEqual(['Best –', 'Ao5 –', 'Ao12 –', 'Ao100 –']);
	const kept = timer.solves;
	timer.solves = Array.from({ length: 100 }, (_, i) => ({
		clientId: `made-${i}`,
		eventId: '333',
		sessionId: timer.sessionId,
		timeMs: 600_000,
		penalty: 'none',
		scramble: '',
		inspectionMs: null,
		createdAt: i,
		source: 'timer',
		syncedAt: null,
		deleted: false
	}));
	await tick();
	expect(text(stats()[3])).toBe('Ao100 10:00.00 new PB');
	await user.click(stats()[3]);
	const dialog = screen.getByRole('dialog', { name: 'Ao100' });
	expect(within(dialog).getAllByRole('listitem')).toHaveLength(100);
	timer.solves = kept;
	await tick();
});

describe('typing times', () => {
	const form = () => within(screen.getByRole('form', { name: 'Type your time' }));
	const field = () => form().getByLabelText<HTMLInputElement>('Time');
	const hint = () => text(screen.getByTestId('typed-hint'));
	const typed = () => text(screen.getByTestId('typed-time'));
	const last = () => within(screen.getByRole('group', { name: 'Last solve' }));

	beforeEach(async () => {
		timer.settings = { ...timer.settings, typing: true };
		await tick();
	});
	afterEach(() => {
		timer.settings = { ...timer.settings, typing: false };
	});

	it('saves many in a row with Enter, each with its own scramble', async () => {
		await user.click(field());
		await user.keyboard('1234');
		expect(hint()).toBe('Time: 12.34');
		await user.keyboard('{Enter}');
		await vi.waitFor(() => expect(timer.solves).toHaveLength(1));
		expect(timer.last).toMatchObject({
			timeMs: 12_340,
			penalty: 'none',
			source: 'manual',
			scramble: 'S1',
			inspectionMs: null
		});
		expect(field().value).toBe('');
		expect(document.activeElement).toBe(field());
		await vi.waitFor(() => expect(shown()).toBe('S2'));

		await user.keyboard('1:05,43{Enter}');
		await vi.waitFor(() => expect(timer.last).toMatchObject({ timeMs: 65_430, scramble: 'S2' }));
		await vi.waitFor(() => expect(shown()).toBe('S3'));
		expect(typed()).toBe('1:05.43');
	});

	it('shows PBs and penalties as after a timed solve', async () => {
		for (const time of ['20', '10']) {
			await user.type(field(), time);
			await user.click(form().getByRole('button', { name: 'Save' }));
			await vi.waitFor(() => expect(typed()).toBe(`${time}.00`));
			await vi.waitFor(() =>
				expect(form().getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(false)
			);
		}
		await vi.waitFor(() => expect(hint()).toBe('PB single'));
		expect(document.activeElement).toBe(field());
		await user.click(last().getByRole('button', { name: '+2' }));
		await vi.waitFor(() => expect(typed()).toBe('12.00+'));
		await user.click(last().getByRole('button', { name: 'Delete' }));
		await user.click(screen.getByRole('button', { name: 'Delete solve' }));
		await vi.waitFor(() => expect(typed()).toBe(''));
		expect(timer.solves).toHaveLength(1);
	});

	it('says what is wrong, until the text changes', async () => {
		await user.type(field(), 'abc{Enter}');
		expect(form().getByRole('alert').textContent).toContain('Enter a time like');
		expect(field().getAttribute('aria-invalid')).toBe('true');
		expect(timer.solves).toHaveLength(0);
		await user.clear(field());
		expect(form().queryByRole('alert')).toBeNull();
	});

	it('saves a DNF, with the time if there is one', async () => {
		await user.click(form().getByRole('button', { name: 'DNF' }));
		await vi.waitFor(() => expect(timer.last).toMatchObject({ timeMs: 0, penalty: 'dnf' }));
		await vi.waitFor(() => expect(shown()).toBe('S2'));
		await user.type(field(), '1234');
		await user.click(form().getByRole('button', { name: 'DNF' }));
		await vi.waitFor(() => expect(timer.last).toMatchObject({ timeMs: 12_340, penalty: 'dnf' }));
		expect(field().value).toBe('');
	});

	it('gives the time back when it could not be saved', async () => {
		const failed = vi.spyOn(timer, 'addSolve').mockRejectedValueOnce(new Error('full'));
		await user.type(field(), '1234{Enter}');
		await vi.waitFor(() => expect(field().value).toBe('1234'));
		expect(toasts.items.map((t) => t.kind)).toEqual(['error']);
		failed.mockRestore();
	});

	it('waits for the scramble', async () => {
		let made = (_: string) => {};
		getScramble.mockImplementationOnce(() => new Promise((r) => (made = r)));
		await pick('New scramble');
		await user.type(field(), '1234{Enter}');
		expect(hint()).toContain('waiting for the scramble');
		expect(timer.solves).toHaveLength(0);
		made('late');
		await vi.waitFor(() => expect(hint()).toBe('Time: 12.34'));
		await user.keyboard('{Enter}');
		await vi.waitFor(() => expect(timer.last?.scramble).toBe('late'));
	});

	it('keys outside the field start no timer, but the shortcuts work', async () => {
		expect(document.querySelector('[data-phase]')).toBeNull();
		await user.type(field(), '12{Enter}');
		await vi.waitFor(() => expect(timer.solves).toHaveLength(1));
		field().blur();
		const space = { code: 'Space', key: ' ' };
		fireEvent.keyDown(window, space);
		await new Promise((r) => setTimeout(r, 30));
		fireEvent.keyUp(window, space);
		fireEvent.keyDown(window, { code: 'Digit3', key: '3', altKey: true });
		await vi.waitFor(() => expect(timer.last?.penalty).toBe('dnf'));
		expect(timer.solves).toHaveLength(1);
	});

	it('leaves FMC its own form, and gives the timer back', async () => {
		await timer.selectEvent('333fm');
		await tick();
		expect(screen.queryByRole('form', { name: 'Type your time' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Save result' })).toBeTruthy();
		await timer.selectEvent('333');
		timer.settings = { ...timer.settings, typing: false };
		await tick();
		expect(screen.queryByRole('form', { name: 'Type your time' })).toBeNull();
		expect(document.querySelector('[data-phase]')).toBeTruthy();
	});
});
