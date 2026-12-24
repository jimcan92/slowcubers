import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PracticeCases } from './practice-cases.svelte.ts';
import { toasts } from './toast.svelte.ts';

/** Scrambles asked for, answered by the tests. */
type Request = { caseId: string; answer: (s: string) => void; fail: () => void };
const requests: Request[] = [];
const { get, prefetch } = vi.hoisted(() => ({ get: vi.fn(), prefetch: vi.fn() }));
vi.mock('#lib/algs/case-scrambler.ts', () => ({
	getCaseScramble: get,
	prefetchCaseScramble: prefetch
}));

const settled = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
	requests.length = 0;
	toasts.items = [];
	prefetch.mockReset();
	get
		.mockReset()
		.mockImplementation(
			(caseId: string) =>
				new Promise<string>((resolve, reject) =>
					requests.push({ caseId, answer: resolve, fail: () => reject(new Error('x')) })
				)
		);
});

async function answer(text: string) {
	requests.at(-1)!.answer(text);
	await settled();
}

describe('PracticeCases', () => {
	it('gives a scramble for a picked case, and every case once per round', async () => {
		const c = new PracticeCases();
		c.pick(['a', 'b', 'c']);
		expect(c.loading).toBe(true);
		expect(c.scramble).toBe('');
		await answer('one');
		expect([c.scramble, c.loading]).toEqual(['one', false]);
		void c.next();
		void c.next();
		expect(requests.map((r) => r.caseId).sort()).toEqual(['a', 'b', 'c']);
	});

	it('makes the scramble of the next case during the solve, and uses that case', async () => {
		const c = new PracticeCases();
		c.pick(['a', 'b', 'c']);
		await answer('one');
		c.prepare();
		c.prepare();
		const upcoming = prefetch.mock.calls[0][0];
		expect(new Set(prefetch.mock.calls.flat())).toEqual(new Set([upcoming]));
		void c.next();
		expect(c.caseId).toBe(upcoming);
	});

	it('drops what is on its way when the pick changes', async () => {
		const c = new PracticeCases();
		c.pick(['a']);
		const late = requests[0];
		c.pick(['b']);
		late.answer('late');
		await settled();
		expect([c.caseId, c.scramble, c.loading]).toEqual(['b', '', true]);
		await answer('for b');
		expect(c.scramble).toBe('for b');

		c.prepare();
		c.pick(['c']);
		expect(c.caseId).toBe('c');
	});

	it('keeps the scramble on screen while its case is still picked', async () => {
		const c = new PracticeCases();
		c.pick(['a']);
		await answer('one');
		c.pick(['a', 'b']);
		expect([c.caseId, c.scramble]).toEqual(['a', 'one']);
		expect(requests).toHaveLength(1);
	});

	it('says when it fails, and tries again', async () => {
		const c = new PracticeCases();
		c.pick(['a']);
		requests[0].fail();
		await settled();
		expect([c.scramble, c.loading]).toEqual(['', false]);
		expect(toasts.items.map((t) => t.kind)).toEqual(['error']);
		void c.next();
		await answer('again');
		expect(c.scramble).toBe('again');
	});

	it('is quiet once the page is gone', async () => {
		const c = new PracticeCases();
		c.pick(['a']);
		c.stop();
		requests[0].fail();
		await settled();
		expect(toasts.items).toEqual([]);
	});
});
