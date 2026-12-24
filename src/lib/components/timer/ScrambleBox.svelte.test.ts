import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { toasts } from '#lib/states/toast.svelte.ts';
import ScrambleBox from './ScrambleBox.svelte';

vi.mock('#lib/timer/scrambler.ts', () => ({ drawScramble: () => new Promise(() => {}) }));

const SCRAMBLE = "R U R' U'";
const user = userEvent.setup();
const write = vi.fn<(text: string) => Promise<void>>();

function setup(props: Record<string, unknown> = {}) {
	const onnext = vi.fn();
	const onprevious = vi.fn();
	const all = {
		eventId: '333',
		scramble: SCRAMBLE,
		loading: false,
		hasPrevious: true,
		onnext,
		onprevious,
		...props
	};
	return { ...render(ScrambleBox, { props: all }), onnext, onprevious };
}

const trigger = () => document.querySelector('summary')!;
const menu = () => document.querySelector('details')!;
const item = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const messages = () => toasts.items.map((t) => [t.kind, t.message]);

beforeEach(() => {
	toasts.items = [];
	write.mockReset().mockResolvedValue();
	vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(write);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('ScrambleBox', () => {
	it('is named by the scramble and the menu it opens', async () => {
		setup();
		expect(screen.getByLabelText(/Scramble menu/)).toBe(trigger());
		const names = trigger().getAttribute('aria-labelledby')!.split(' ');
		expect(names.map((id) => text(document.getElementById(id)!))).toEqual([
			SCRAMBLE,
			'Scramble menu'
		]);
		expect(menu().open).toBe(false);
		await user.click(trigger());
		expect(menu().open).toBe(true);
		expect([...menu().querySelectorAll('li button > span')].map(text)).toEqual([
			'New scramble',
			'Previous scramble',
			'Copy scramble',
			'Show larger'
		]);
	});

	it('asks for a new scramble or the one before, and closes', async () => {
		const { onnext, onprevious } = setup();
		await user.click(trigger());
		await user.click(item('New scramble'));
		expect(onnext).toHaveBeenCalledOnce();
		expect(menu().open).toBe(false);
		await user.click(trigger());
		await user.click(item('Previous scramble'));
		expect(onprevious).toHaveBeenCalledOnce();
		expect(menu().open).toBe(false);
	});

	it('disables the previous scramble without one, and hides it where it is not offered', async () => {
		const { rerender } = setup({ hasPrevious: false });
		expect(item('Previous scramble').disabled).toBe(true);
		await rerender({ onprevious: undefined });
		expect(screen.queryByRole('button', { name: 'Previous scramble' })).toBeNull();
	});

	it('copies the scramble', async () => {
		setup();
		await user.click(trigger());
		await user.click(item('Copy scramble'));
		expect(write).toHaveBeenCalledWith(SCRAMBLE);
		await vi.waitFor(() => expect(messages()).toEqual([['success', 'Scramble copied']]));
		expect(menu().open).toBe(false);
	});

	it('says so when the browser refuses to copy', async () => {
		write.mockRejectedValue(new Error('NotAllowedError'));
		setup();
		await user.click(trigger());
		await user.click(item('Copy scramble'));
		await vi.waitFor(() =>
			expect(messages()).toEqual([['error', 'This browser did not allow copying.']])
		);
		expect(menu().open).toBe(false);
	});

	it('shows the scramble larger', async () => {
		setup();
		await user.click(trigger());
		await user.click(item('Show larger'));
		expect(text(screen.getByRole('dialog', { name: 'Scramble' }))).toContain(SCRAMBLE);
		expect(menu().open).toBe(false);
	});

	it('closes on Escape, and gives the focus back only when the menu had it', async () => {
		setup();
		await user.click(trigger());
		item('Copy scramble').focus();
		await user.keyboard('{Escape}');
		expect(menu().open).toBe(false);
		expect(document.activeElement).toBe(trigger());

		await user.click(trigger());
		trigger().blur();
		await user.keyboard('{Escape}');
		expect(menu().open).toBe(false);
		expect(document.activeElement).toBe(document.body);
	});

	it('closes on a press outside or when the focus leaves, not on a press inside', async () => {
		setup();
		const outside = document.body.appendChild(document.createElement('button'));
		await user.click(trigger());
		fireEvent.pointerDown(menu().querySelector('ul')!);
		expect(menu().open).toBe(true);
		fireEvent.pointerDown(outside);
		expect(menu().open).toBe(false);

		await user.click(trigger());
		trigger().focus();
		outside.focus();
		expect(menu().open).toBe(false);
		outside.remove();
	});

	it('a second tap closes it, though the page takes the focus away on each', async () => {
		setup();
		const blur = () => (document.activeElement as HTMLElement).blur();
		window.addEventListener('click', blur, true);
		await user.click(trigger());
		expect(menu().open).toBe(true);
		await user.click(trigger());
		expect(menu().open).toBe(false);
		window.removeEventListener('click', blur, true);
	});

	it('closes while a scramble is made, and can try again when that failed', async () => {
		const { rerender, onnext } = setup();
		await user.click(trigger());
		await rerender({ scramble: '', loading: true });
		expect(menu().open).toBe(false);
		expect(text(trigger())).toBe('Generating scramble…');
		expect(item('New scramble').disabled).toBe(true);

		await rerender({ loading: false });
		expect(text(trigger())).toBe('No scramble');
		await user.click(trigger());
		expect(menu().open).toBe(true);
		expect(item('Copy scramble').disabled).toBe(true);
		expect(item('Show larger').disabled).toBe(true);
		expect(item('Previous scramble').disabled).toBe(false);
		await user.click(item('New scramble'));
		expect(onnext).toHaveBeenCalledOnce();
	});
});
