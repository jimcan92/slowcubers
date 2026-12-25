import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import type { StoredSolve } from '#lib/timer/db.ts';
import EditSolveDialog from './EditSolveDialog.svelte';
import LastSolveActions from './LastSolveActions.svelte';

const user = userEvent.setup();
const solve = (change: Partial<StoredSolve> = {}): StoredSolve => ({
	clientId: 'a',
	eventId: '333',
	sessionId: '333:default',
	timeMs: 12_340,
	penalty: 'none',
	inspectionMs: null,
	scramble: 'R',
	source: 'timer',
	createdAt: 1,
	syncedAt: null,
	deleted: false,
	...change
});

afterEach(cleanup);

describe('the penalty buttons', () => {
	const off = () =>
		screen
			.getAllByRole<HTMLButtonElement>('button')
			.map((b) => [b.textContent?.trim(), b.disabled]);
	const show = (s: StoredSolve) =>
		render(LastSolveActions, { solve: s, onpenalty: vi.fn(), ondelete: vi.fn() });

	it('all work on a solve with a time', () => {
		show(solve({ penalty: 'dnf' }));
		expect(off()).toEqual([
			['+2', false],
			['DNF', false],
			['Delete', false]
		]);
	});

	it('cannot turn a DNF without a time into a result', () => {
		show(solve({ timeMs: 0, penalty: 'dnf' }));
		expect(off()).toEqual([
			['+2', true],
			['DNF', true],
			['Delete', false]
		]);
	});

	it('can still make an old 0.00 a DNF', () => {
		show(solve({ timeMs: 0 }));
		expect(off()).toEqual([
			['+2', true],
			['DNF', false],
			['Delete', false]
		]);
	});

	it('have no +2 for FMC', () => {
		show(solve({ eventId: '333fm', timeMs: 2800 }));
		expect(off()).toEqual([
			['DNF', false],
			['Delete', false]
		]);
	});
});

describe('EditSolveDialog', () => {
	const onsave = vi.fn();
	beforeEach(() => onsave.mockReset());
	const open = (s: StoredSolve) =>
		render(EditSolveDialog, { solve: s, fm: s.eventId === '333fm', onsave });
	const field = () => screen.getByRole<HTMLInputElement>('textbox');
	const pick = (name: string) => user.click(screen.getByRole('radio', { name }));
	const save = () => user.click(screen.getByRole('button', { name: 'Save' }));

	it('a DNF without a time needs one to become a result', async () => {
		open(solve({ timeMs: 0, penalty: 'dnf' }));
		expect(field().value).toBe('');
		await pick('+2');
		await save();
		expect(onsave).not.toHaveBeenCalled();
		expect(screen.getByText('Enter a time like 12.34 or 1:05.43.')).toBeTruthy();
		await user.type(field(), '9.5');
		await save();
		expect(onsave).toHaveBeenCalledExactlyOnceWith('a', { penalty: 'plus2', timeMs: 9500 });
	});

	it('a DNF without a time can be saved as it is', async () => {
		open(solve({ timeMs: 0, penalty: 'dnf' }));
		await save();
		expect(onsave).toHaveBeenCalledExactlyOnceWith('a', { penalty: 'dnf', timeMs: undefined });
	});

	it('a time cannot be taken away', async () => {
		open(solve({ penalty: 'dnf' }));
		await user.clear(field());
		await save();
		expect(onsave).not.toHaveBeenCalled();
	});

	it('has no +2 for FMC, and drops an old one', async () => {
		open(solve({ eventId: '333fm', timeMs: 2800, penalty: 'plus2' }));
		const names = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'));
		expect(names).toEqual(['None', 'DNF']);
		await save();
		expect(onsave).toHaveBeenCalledExactlyOnceWith('a', { penalty: 'none', timeMs: undefined });
	});
});
