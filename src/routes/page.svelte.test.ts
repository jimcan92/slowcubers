import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { tick } from 'svelte';
import { timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import Timer from './+page.svelte';

const { getScramble } = vi.hoisted(() => ({ getScramble: vi.fn<() => Promise<string>>() }));
vi.mock('$app/navigation', () => ({ pushState: vi.fn() }));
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
