import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PracticeDb } from '#lib/algs/practice-db.ts';
import { PracticeState } from './practice.svelte.ts';

let n = 0;
let prefix: string;
const open = (userId: string | null) => new PracticeDb(`${prefix}-${userId ?? 'shared'}`);
const make = () => new PracticeState(open);

async function started(userId: string | null = null) {
	const p = make();
	await p.setAccount(userId);
	return p;
}

const time = (timeMs: number) => ({ timeMs, penalty: 'none' as const });
const times = (p: PracticeState) => p.solves.map((s) => s.timeMs);
async function stored(userId: string | null) {
	const db = open(userId);
	const rows = await db.solves.orderBy('createdAt').toArray();
	db.close();
	return rows.map((r) => r.timeMs);
}

beforeEach(() => {
	prefix = `practice-${++n}`;
	// Tests are quicker than people: without this, solves share a millisecond and have no order.
	let ms = Date.now();
	vi.spyOn(Date, 'now').mockImplementation(() => ++ms);
	return () => vi.restoreAllMocks();
});

describe('PracticeState', () => {
	it('saves, edits, deletes and undoes, and has it all after a reload', async () => {
		const p = await started();
		const a = await p.add('oll-1', time(2000.4), 'R U');
		const b = await p.add('pll-t', time(3000), 'F');
		await p.add('oll-1', time(4000), 'D');
		expect(p.solves[0]).toMatchObject({ caseId: 'oll-1', timeMs: 2000, scramble: 'R U' });
		await p.setPenalty(b.id, 'plus2');
		expect(p.solves[1].penalty).toBe('plus2');

		const undo = await p.remove(a.id);
		expect(times(p)).toEqual([3000, 4000]);
		expect(await stored(null)).toEqual([3000, 4000]);
		await undo();
		await undo();
		expect(times(p)).toEqual([2000, 3000, 4000]);

		const again = await started();
		expect(again.solves).toEqual(p.solves);
	});

	it('keeps a DNF without a time a DNF', async () => {
		const p = await started();
		const { id } = await p.add('oll-1', { timeMs: 0, penalty: 'dnf' }, 'R');
		await p.setPenalty(id, 'plus2');
		await p.setPenalty(id, 'none');
		expect(p.solves[0].penalty).toBe('dnf');
	});

	it('throws when used before the account is known', async () => {
		await expect(make().add('oll-1', time(1), 'R')).rejects.toThrow(/setAccount/);
	});

	it('keeps a time saved while the others load', async () => {
		await (await started()).add('oll-1', time(1000), 'R');
		const p = make();
		const loading = p.setAccount(null);
		await Promise.all([p.add('oll-1', time(2000), 'R'), loading]);
		expect(times(p)).toEqual([1000, 2000]);
	});

	it('moves the times made logged out to the member, once', async () => {
		const p = await started();
		await p.add('oll-1', time(1000), 'R');
		await p.setAccount('ana');
		expect(times(p)).toEqual([1000]);
		expect(await stored(null)).toEqual([]);
		expect(times(await started('ana'))).toEqual([1000]);
		// Nothing of hers for the next one, or after the logout.
		await p.setAccount('ben');
		expect(times(p)).toEqual([]);
		await p.setAccount(null);
		expect(times(p)).toEqual([]);
	});

	it('never shows or saves to the other account when it changes in between', async () => {
		const p = await started('ana');
		const mine = await p.add('oll-1', time(1000), 'R');
		const saving = p.add('oll-1', time(1500), 'R');
		const editing = p.setPenalty(mine.id, 'dnf');
		const switching = p.setAccount('ben');
		expect(times(p)).toEqual([]);
		await Promise.all([saving, editing, switching]);
		expect(times(p)).toEqual([]);
		expect(await stored('ana')).toEqual([1000, 1500]);
		expect(await stored('ben')).toEqual([]);
		await p.setAccount('ana');
		expect(p.solves.map((s) => s.penalty)).toEqual(['dnf', 'none']);
	});

	it('ignores a list that arrives after another account was opened', async () => {
		await (await started('ana')).add('oll-1', time(1000), 'R');
		const p = make();
		const [first, second] = [p.setAccount('ana'), p.setAccount('ben')];
		await Promise.all([first, second]);
		expect(times(p)).toEqual([]);
	});

	it('undoes a delete in the account it was made in', async () => {
		const p = await started('ana');
		const { id } = await p.add('oll-1', time(1000), 'R');
		const undo = await p.remove(id);
		await p.setAccount('ben');
		await undo();
		expect(times(p)).toEqual([]);
		expect(await stored('ana')).toEqual([1000]);
		expect(await stored('ben')).toEqual([]);
	});

	it('says when a time is gone from this browser, and shows what is really there', async () => {
		const p = await started();
		const a = await p.add('oll-1', time(1000), 'R');
		const b = await p.add('oll-1', time(2000), 'R');
		await p.add('oll-1', time(3000), 'R');
		const other = await started();
		await other.remove(a.id);
		await expect(p.setPenalty(a.id, 'dnf')).rejects.toThrow(/any more/);
		expect(times(p)).toEqual([2000, 3000]);
		await other.remove(b.id);
		await expect(p.remove(b.id)).rejects.toThrow(/any more/);
		expect(times(p)).toEqual([3000]);
	});

	it('rejects, and stays usable, when the database cannot be opened', async () => {
		const p = new PracticeState((id) => {
			const db = open(id);
			db.on('ready', () => Promise.reject(new Error('blocked')));
			return db;
		});
		await expect(p.setAccount(null)).rejects.toThrow();
		await expect(p.init()).rejects.toThrow();
		await expect(p.add('oll-1', time(1000), 'R')).rejects.toThrow();
		expect(p.solves).toEqual([]);
	});

	it('still shows the times of the member when the logged-out ones cannot be read', async () => {
		await (await started('ana')).add('oll-1', time(1000), 'R');
		const p = new PracticeState((id) => {
			const db = open(id);
			if (!id) db.on('ready', () => Promise.reject(new Error('blocked')));
			return db;
		});
		await p.setAccount('ana');
		expect(times(p)).toEqual([1000]);
	});
});
