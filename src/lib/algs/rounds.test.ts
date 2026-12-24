import { describe, expect, it } from 'vitest';
import type { Random } from './random.ts';
import { Rounds } from './rounds.ts';

function seeded(seed: number): Random {
	return () => {
		seed = (seed * 1103515245 + 12345) % 2 ** 31;
		return seed / 2 ** 31;
	};
}

const take = (rounds: Rounds, n: number) => Array.from({ length: n }, () => rounds.next());

describe('Rounds', () => {
	it('gives each case once per round, in different orders', () => {
		const ids = ['a', 'b', 'c', 'd', 'e'];
		const rounds = new Rounds(ids, seeded(1));
		const orders = Array.from({ length: 50 }, () => take(rounds, 5));
		for (const order of orders) expect([...order].sort()).toEqual(ids);
		expect(new Set(orders.map((o) => o.join(''))).size).toBeGreaterThan(20);
	});

	it.each([2, 3, 4])('never repeats a case across rounds with %i cases', (n) => {
		const rounds = new Rounds(['a', 'b', 'c', 'd'].slice(0, n), seeded(2));
		const given = take(rounds, 400);
		for (let i = 1; i < given.length; i++) expect(given[i]).not.toBe(given[i - 1]);
	});

	it('repeats a single case, and gives nothing without a pick', () => {
		expect(take(new Rounds(['a'], seeded(1)), 3)).toEqual(['a', 'a', 'a']);
		expect(new Rounds([], seeded(1)).next()).toBeUndefined();
		// An id picked twice counts once.
		expect(take(new Rounds(['a', 'a', 'b'], seeded(1)), 2).sort()).toEqual(['a', 'b']);
	});

	it('goes on with the round when the pick changes', () => {
		for (let seed = 1; seed <= 50; seed++) {
			const rounds = new Rounds(['a', 'b', 'c', 'd'], seeded(seed));
			const [first, second] = take(rounds, 2) as string[];
			const [third, fourth] = ['a', 'b', 'c', 'd'].filter((id) => id !== first && id !== second);
			// One that was given and one that was not go; e is new.
			rounds.setCases([second, third, 'e']);
			expect(take(rounds, 2).sort()).toEqual([third, 'e'].sort());
			const next = take(rounds, 3);
			expect(next).not.toContain(fourth);
			expect([...next].sort()).toEqual([second, third, 'e'].sort());
		}
	});

	it('does not give a case again when it is dropped and picked again in the same round', () => {
		for (let seed = 1; seed <= 20; seed++) {
			const rounds = new Rounds(['a', 'b', 'c'], seeded(seed));
			const first = rounds.next()!;
			rounds.setCases(['a', 'b', 'c'].filter((id) => id !== first));
			rounds.setCases(['a', 'b', 'c']);
			expect(take(rounds, 2)).not.toContain(first);
		}
	});

	it('can go to no cases and back', () => {
		const rounds = new Rounds(['a', 'b'], seeded(3));
		rounds.next();
		rounds.setCases([]);
		expect(rounds.next()).toBeUndefined();
		rounds.setCases(['c']);
		expect(rounds.next()).toBe('c');
	});

	it('uses crypto when no random is given', () => {
		expect(take(new Rounds(['a', 'b', 'c']), 3).sort()).toEqual(['a', 'b', 'c']);
	});
});
