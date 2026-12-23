import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import SessionPicker, { ALL } from './SessionPicker.svelte';

const sessions = [{ id: 'a', eventId: '333', name: 'Session 1', createdAt: 1 }];
const options = () => screen.getAllByRole('option').map((o) => o.textContent);
const rename = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Rename session' });

describe('SessionPicker', () => {
	afterEach(cleanup);

	it('offers all sessions only when asked, also with one session', () => {
		const { unmount } = render(SessionPicker, { sessions, value: 'a', onselect: () => {} });
		expect(options()).toEqual(['Session 1']);
		unmount();
		render(SessionPicker, { sessions, value: 'a', all: true, onselect: () => {} });
		expect(options()).toEqual(['All sessions', 'Session 1']);
		expect(rename().disabled).toBe(false);
	});

	it('cannot rename all sessions', () => {
		render(SessionPicker, { sessions, value: ALL, all: true, onselect: () => {} });
		expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe(ALL);
		expect(rename().disabled).toBe(true);
	});

	it('reports the choice', async () => {
		const onselect = vi.fn();
		render(SessionPicker, { sessions, value: 'a', all: true, onselect });
		await fireEvent.change(screen.getByRole('combobox'), { target: { value: ALL } });
		expect(onselect).toHaveBeenCalledWith(ALL);
	});
});
