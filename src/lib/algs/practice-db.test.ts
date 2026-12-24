import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimPractice, openPracticeDb, PracticeDb, practiceDbName } from './practice-db.ts';

const row = (id: string, createdAt = 1) => ({
	id,
	caseId: 'oll-1',
	timeMs: 2000,
	penalty: 'none' as const,
	scramble: 'R',
	createdAt
});

let n = 0;
let shared: PracticeDb;
let member: PracticeDb;
const ids = async (db: PracticeDb) => (await db.solves.toCollection().primaryKeys()).sort();

beforeEach(() => {
	shared = new PracticeDb(`shared-${++n}`);
	member = openPracticeDb(`u${n}`);
});

afterEach(async () => {
	vi.restoreAllMocks();
	await shared.delete();
	await member.delete();
});

it('has a database per account, apart from the solves', () => {
	expect(practiceDbName(null)).toBe('slowcubers-practice');
	expect(practiceDbName('ana')).toBe('slowcubers-practice-user-ana');
	expect(member.name).toBe(practiceDbName(`u${n}`));
});

describe('claimPractice', () => {
	it('moves the logged-out times, and adds nothing twice', async () => {
		await shared.solves.bulkAdd([row('a'), row('b')]);
		await member.solves.add(row('mine'));
		expect(await claimPractice(shared, member)).toBe(2);
		expect(await ids(member)).toEqual(['a', 'b', 'mine']);
		expect(await ids(shared)).toEqual([]);
		expect(await claimPractice(shared, member)).toBe(0);
		expect(await ids(member)).toEqual(['a', 'b', 'mine']);
	});

	it('leaves the shared times when the copy fails', async () => {
		await shared.solves.add(row('a'));
		vi.spyOn(member.solves, 'bulkAdd').mockRejectedValueOnce(new Error('full'));
		await expect(claimPractice(shared, member)).rejects.toThrow();
		expect(await ids(shared)).toEqual(['a']);
		expect(await ids(member)).toEqual([]);
	});

	it('finishes after a crash between copy and removal, and keeps what was changed since', async () => {
		await shared.solves.add(row('a'));
		vi.spyOn(shared.solves, 'bulkDelete').mockRejectedValueOnce(new Error('crash'));
		await expect(claimPractice(shared, member)).rejects.toThrow();
		expect(await ids(shared)).toEqual(['a']);
		expect(await ids(member)).toEqual(['a']);

		await member.solves.update('a', { penalty: 'dnf' });
		await claimPractice(shared, member);
		expect(await ids(shared)).toEqual([]);
		expect((await member.solves.toArray()).map((s) => s.penalty)).toEqual(['dnf']);
	});

	it('two tabs at once neither lose nor duplicate', async () => {
		await shared.solves.bulkAdd(Array.from({ length: 30 }, (_, i) => row(`r${i}`, i)));
		const [tab, to] = [new PracticeDb(shared.name), new PracticeDb(member.name)];
		await Promise.all([claimPractice(shared, member), claimPractice(tab, to)]);
		expect(await member.solves.count()).toBe(30);
		expect(await shared.solves.count()).toBe(0);
		tab.close();
		to.close();
	});
});
