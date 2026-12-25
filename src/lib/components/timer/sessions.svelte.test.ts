import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { TimerState, timer } from '#lib/states/timer.svelte.ts';
import { toasts } from '#lib/states/toast.svelte.ts';
import { SlowCubersDb } from '#lib/timer/db.ts';
import { solveText } from '#lib/timer/share.ts';
import SessionPanel from './SessionPanel.svelte';
import SolveDialog from './SolveDialog.svelte';

const user = userEvent.setup();
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => user.click(button(name));
const five = { timeMs: 5000, penalty: 'none', inspectionMs: null } as const;
const names = () => timer.sessions.map((s) => s.name);
const here = () => timer.sessions.find((s) => s.id === timer.sessionId)?.name;
const toast = () => toasts.items.at(-1);

let n = 0;
beforeEach(async () => {
	// Solves and sessions made within one millisecond have no order.
	let ms = Date.now();
	vi.spyOn(Date, 'now').mockImplementation(() => ++ms);
	localStorage.clear();
	toasts.items = [];
	// The components use the one timer of the app: give it an empty database each time.
	const db = new SlowCubersDb(`dialogs-${++n}`);
	timer['openDb'] = new TimerState(() => db)['openDb'];
	timer['account'] = undefined;
	await timer.setAccount(null);
	await timer.addSolve(five, 'A');
	await timer.addSolve(five, 'B');
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

/** The panel, with the dialog of session "Two", which has one solve, open. */
async function editTwo() {
	await timer.newSession('Two');
	await timer.addSolve(five, 'C');
	render(SessionPanel);
	await press('Edit session');
}

describe('Edit session', () => {
	/** Of this dialog: the one for a new session has such a field too. */
	const nameField = () => {
		const dialog = screen.queryByRole('dialog', { name: 'Edit session' });
		return dialog && within(dialog).getByLabelText<HTMLInputElement>('Session name');
	};

	it('renames', async () => {
		await editTwo();
		const field = nameField()!;
		expect(field.value).toBe('Two');
		await user.clear(field);
		await user.type(field, ' OH ');
		await press('Save');
		await vi.waitFor(() => expect(names()).toEqual(['Session 1', 'OH']));
		expect(nameField()).toBeNull();
	});

	it('the first session cannot be deleted, and one alone cannot be merged', async () => {
		render(SessionPanel);
		await press('Edit session');
		expect(screen.queryByRole('button', { name: 'Delete session' })).toBeNull();
		expect(screen.getByText(/this one cannot be deleted/)).toBeTruthy();
		expect(screen.queryByLabelText('Merge into another session')).toBeNull();
		await press('Clear solves');
		expect(screen.getByText('Clear the 2 solves of Session 1?')).toBeTruthy();
	});

	it('asks before it deletes, and Undo brings everything back', async () => {
		await editTwo();
		await press('Delete session');
		expect(screen.getByText('Delete Two and its 1 solve?')).toBeTruthy();
		expect(document.activeElement).toBe(button('Back'));
		await press('Back');
		expect(document.activeElement).toBe(button('Delete session'));
		expect(names()).toEqual(['Session 1', 'Two']);

		await press('Delete session');
		await press('Delete session');
		await vi.waitFor(() => expect(toast()?.message).toBe('Two deleted'));
		expect(names()).toEqual(['Session 1']);
		expect(here()).toBe('Session 1');
		toast()!.action!.run();
		await vi.waitFor(() => expect(here()).toBe('Two'));
		expect(timer.solves).toHaveLength(1);
	});

	it('merges into the chosen session', async () => {
		await editTwo();
		await user.selectOptions(screen.getByLabelText('Merge into another session'), 'Session 1');
		await press('Merge');
		expect(screen.getByText('Merge Two and its 1 solve into Session 1?')).toBeTruthy();
		await press('Merge');
		await vi.waitFor(() => expect(toast()?.message).toBe('Two merged into Session 1'));
		expect(timer.solves).toHaveLength(3);
	});

	it('keeps what was typed when a sync reads the sessions again', async () => {
		await editTwo();
		const field = nameField()!;
		await user.type(field, '!');
		await timer.refresh();
		expect(field.value).toBe('Two!');
	});
});

describe('the solve dialog', () => {
	const open = () => render(SolveDialog, { id: timer.last!.clientId });
	const field = () => screen.getByLabelText<HTMLTextAreaElement>('Comment');

	it('moves a solve, only when there is another session', async () => {
		const { unmount } = open();
		expect(screen.queryByLabelText('Move to session')).toBeNull();
		unmount();
		await timer.newSession('Two');
		await timer.selectSession(timer.sessions[0].id);
		open();
		const select = screen.getByLabelText<HTMLSelectElement>('Move to session');
		expect(within(select).getAllByRole('option')).toHaveLength(2);
		await user.selectOptions(select, 'Two');
		await press('Move');
		await vi.waitFor(() => expect(toast()?.message).toBe('Solve moved to Two'));
		expect(timer.solves.map((s) => s.scramble)).toEqual(['A']);
		expect(screen.queryByLabelText('Comment')).toBeNull();
		toast()!.action!.run();
		await vi.waitFor(() => expect(timer.solves).toHaveLength(2));
	});

	it('saves the comment on leaving the field, and the list tells of it', async () => {
		open();
		await user.type(field(), ' Lucky ');
		expect(timer.last?.comment).toBeUndefined();
		await user.tab();
		await vi.waitFor(() => expect(timer.last?.comment).toBe('Lucky'));
		expect(solveText('333', timer.last!)).not.toContain('Lucky');
		cleanup();
		render(SessionPanel);
		expect(screen.getAllByRole('button', { name: /, has a comment$/ })).toHaveLength(1);
	});

	it('saves it on closing without leaving the field, and only a change', async () => {
		const save = vi.spyOn(timer, 'setComment');
		open();
		await user.type(field(), 'Lockup');
		cleanup();
		await vi.waitFor(() => expect(timer.last?.comment).toBe('Lockup'));
		open();
		expect(field().value).toBe('Lockup');
		await user.click(field());
		cleanup();
		expect(save).toHaveBeenCalledTimes(1);
		open();
		await user.clear(field());
		cleanup();
		await vi.waitFor(() => expect(timer.last?.comment).toBe(''));
		save.mockRestore();
	});
});
