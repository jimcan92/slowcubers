import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { findCase, findSet } from '#lib/algs/sets.ts';
import { practice } from '#lib/states/practice.svelte.ts';
import CaseDialog from './CaseDialog.svelte';
import CaseGrid from './CaseGrid.svelte';
import CaseImage from './CaseImage.svelte';
import CasePicker from './CasePicker.svelte';

const user = userEvent.setup();
const pll = findSet('pll')!;

beforeEach(() => void (practice.solves = []));
afterEach(cleanup);

describe('CaseImage', () => {
	it('is a drawing with the name of the case', () => {
		render(CaseImage, { case: findCase('pll-t')! });
		const svg = screen.getByRole('img', { name: 'T perm' });
		expect(svg.querySelectorAll('.sticker')).toHaveLength(21);
		expect(svg.querySelectorAll('.arrow')).toHaveLength(2);
		// Two heads for each swap.
		expect(svg.querySelectorAll('.arrow polygon')).toHaveLength(4);
	});
});

describe('CaseGrid', () => {
	it('has every case once, under its group, and opens the one tapped', async () => {
		const onopen = vi.fn();
		render(CaseGrid, { cases: pll.cases, onopen });
		expect(screen.getAllByRole('button')).toHaveLength(21);
		expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
			'Edges only',
			'Adjacent corners',
			'Opposite corners'
		]);
		const group = screen.getByRole('region', { name: 'Edges only' });
		expect(within(group).getAllByRole('button')).toHaveLength(4);
		const button = screen.getByRole('button', { name: /^T perm R U R' U'/ });
		await user.click(button);
		expect(onopen).toHaveBeenCalledExactlyOnceWith(findCase('pll-t'));
	});
});

describe('CaseDialog', () => {
	const row = (caseId: string, timeMs: number, penalty: 'none' | 'dnf' = 'none') => ({
		id: `${caseId}-${timeMs}`,
		caseId,
		timeMs,
		penalty,
		scramble: 'R',
		createdAt: timeMs
	});

	it('shows all algorithms and the way to practise the case', () => {
		const shown = findCase('pll-t')!;
		render(CaseDialog, { case: shown });
		const dialog = screen.getByRole('dialog', { name: 'T perm' });
		expect(within(dialog).getByRole('img', { name: 'T perm' })).toBeTruthy();
		const algs = within(dialog).getAllByRole('listitem');
		expect(algs.map((a) => a.textContent?.trim())).toEqual(shown.algs);
		expect(within(dialog).getByRole('link').getAttribute('href')).toBe('/practice?case=pll-t');
		expect(within(dialog).queryByTestId('case-times')).toBeNull();
	});

	it('shows the own times for this case only', () => {
		practice.solves = [
			row('pll-t', 2000),
			row('pll-ua', 500),
			row('pll-t', 3000),
			row('pll-t', 1000, 'dnf'),
			row('pll-t', 4000),
			row('pll-t', 6000)
		];
		render(CaseDialog, { case: findCase('pll-t') });
		const times = [...screen.getByTestId('case-times').children].map((el) => el.textContent);
		expect(times).toEqual(['Count 5', 'Best 2.00', 'Mean 3.75', 'Ao5 4.33']);
	});
});

describe('CasePicker', () => {
	const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
	const done = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Done' });

	function open(picked: string[]) {
		const ondone = vi.fn();
		render(CasePicker, { open: true, set: pll, picked, ondone });
		return ondone;
	}

	it('picks single cases and whole groups', async () => {
		const ondone = open(['pll-t']);
		expect(screen.getAllByRole('checkbox')).toHaveLength(21 + 3);
		expect(screen.getByText('1 of 21 picked')).toBeTruthy();
		expect(box('T perm').checked).toBe(true);
		expect(box('Adjacent corners').indeterminate).toBe(true);
		expect(box('Edges only').indeterminate).toBe(false);

		await user.click(box('Edges only'));
		expect(box('H perm').checked).toBe(true);
		await user.click(box('H perm'));
		expect(box('Edges only').checked).toBe(false);
		expect(box('Edges only').indeterminate).toBe(true);
		await user.click(box('T perm'));
		await user.click(box('T perm'));
		await user.click(done());
		expect(ondone).toHaveBeenCalledExactlyOnceWith(['pll-ua', 'pll-ub', 'pll-z', 'pll-t']);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('completes a group that is partly picked', async () => {
		open(['pll-ua']);
		await user.click(box('Edges only'));
		expect(box('Edges only').checked).toBe(true);
		expect(box('Edges only').indeterminate).toBe(false);
		expect(screen.getByText('4 of 21 picked')).toBeTruthy();
	});

	it('needs at least one case', async () => {
		const ondone = open(['pll-t']);
		await user.click(screen.getByRole('button', { name: 'None' }));
		expect(screen.getByText('Pick at least one case.')).toBeTruthy();
		expect(done().disabled).toBe(true);
		await user.click(done());
		expect(ondone).not.toHaveBeenCalled();
		await user.click(screen.getByRole('button', { name: 'All' }));
		await user.click(done());
		expect(ondone.mock.calls[0][0]).toHaveLength(21);
	});

	it('closes when the set changes under it, as its draft is about the other one', async () => {
		const ondone = vi.fn();
		const { rerender } = render(CasePicker, { open: true, set: pll, picked: ['pll-t'], ondone });
		const f2l = { set: findSet('f2l')!, picked: ['f2l-1'], ondone };
		await rerender(f2l);
		expect(screen.queryByRole('dialog')).toBeNull();
		await rerender({ open: true, ...f2l });
		expect(screen.getByText('1 of 41 picked')).toBeTruthy();
		await user.click(done());
		expect(ondone).toHaveBeenCalledExactlyOnceWith(['f2l-1']);
	});

	it('leaves the pick alone when it is closed without Done', async () => {
		const ondone = vi.fn();
		const props = { set: pll, picked: ['pll-t'], ondone };
		const { rerender } = render(CasePicker, { open: true, ...props });
		await user.click(screen.getByRole('button', { name: 'All' }));
		await user.click(screen.getByRole('button', { name: 'Close' }));
		expect(ondone).not.toHaveBeenCalled();
		await rerender({ open: false, ...props });
		await rerender({ open: true, ...props });
		expect(screen.getByText('1 of 21 picked')).toBeTruthy();
	});
});
