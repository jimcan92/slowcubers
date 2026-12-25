import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { theme } from '#lib/states/theme.svelte.ts';
import ThemePicker from './ThemePicker.svelte';

const user = userEvent.setup();
const trigger = () => document.querySelector('summary')!;
const menu = () => document.querySelector('details')!;
const item = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
	localStorage.clear();
	render(ThemePicker);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('ThemePicker', () => {
	it('sets the theme and closes, with the focus on the trigger only for the keyboard', async () => {
		await user.click(trigger());
		await user.click(item('Nord'));
		expect(theme.current).toBe('nord');
		expect(menu().open).toBe(false);
		expect(document.activeElement).toBe(document.body);

		await user.click(trigger());
		item('Dim').focus();
		await user.keyboard('{Enter}');
		expect(theme.current).toBe('dim');
		expect(menu().open).toBe(false);
		expect(document.activeElement).toBe(trigger());
	});

	it('a second tap closes it, though the page takes the focus away on each', async () => {
		const blur = () => (document.activeElement as HTMLElement).blur();
		window.addEventListener('click', blur, true);
		await user.click(trigger());
		expect(menu().open).toBe(true);
		await user.click(trigger());
		expect(menu().open).toBe(false);
		window.removeEventListener('click', blur, true);
	});

	it('closes on Escape, a press outside, or when the focus leaves', async () => {
		const outside = document.body.appendChild(document.createElement('button'));
		await user.click(trigger());
		item('System').focus();
		await user.keyboard('{Escape}');
		expect(menu().open).toBe(false);
		expect(document.activeElement).toBe(trigger());

		await user.click(trigger());
		fireEvent.pointerDown(item('System'));
		expect(menu().open).toBe(true);
		fireEvent.pointerDown(outside);
		expect(menu().open).toBe(false);

		await user.click(trigger());
		trigger().focus();
		outside.focus();
		expect(menu().open).toBe(false);
		outside.remove();
	});

	it('scrolls to the chosen theme, and stays at the top for one of the first', async () => {
		const list = menu().querySelector('ul')!;
		const rows = [...list.children];
		vi.spyOn(list, 'clientHeight', 'get').mockReturnValue(214);
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(38);
		vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
			this: HTMLElement
		) {
			return 8 + 38 * rows.indexOf(this);
		});
		theme.set('nord');
		await user.click(trigger());
		fireEvent(menu(), new Event('toggle'));
		const row = rows.indexOf(item('Nord').closest('li')!);
		expect(list.scrollTop).toBe(8 + 38 * (row - 2));

		await user.click(trigger());
		theme.set('light');
		await user.click(trigger());
		fireEvent(menu(), new Event('toggle'));
		expect(list.scrollTop).toBe(0);
	});
});
