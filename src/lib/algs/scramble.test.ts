import { describe, expect, it } from 'vitest';
import min2phase from '#lib/vendor/min2phase/min2phase.js';
import { applyAlg, invertAlg, isSolved, parseAlg, SOLVED, turnHome } from './cube.ts';
import type { Random } from './random.ts';
import { caseOf } from './recognise.ts';
import { caseScramble, randomCaseState, solution } from './scramble.ts';
import { ALG_SETS, findCase } from './sets.ts';

/** Repeatable random numbers (mulberry32), so a failure here can be looked into. */
function seeded(seed: number): Random {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
}

const allCases = ALG_SETS.flatMap((s) => s.cases);

/** How often each different value comes up in `n` random states of a case. */
function tally(caseId: string, n: number, view: (state: string) => string): Map<string, number> {
	const c = findCase(caseId)!;
	const random = seeded(7);
	const counts = new Map<string, number>();
	for (let i = 0; i < n; i++) {
		const seen = view(randomCaseState(c, random));
		counts.set(seen, (counts.get(seen) ?? 0) + 1);
	}
	return counts;
}

/** The state after the top layer is turned the right way and the main algorithm is done. */
function after(caseId: string, solved: number[], state: string): string {
	return ['', 'U', 'U2', "U'"]
		.map((u) => turnHome(applyAlg(state, `${u} ${findCase(caseId)!.algs[0]}`)))
		.find((s) => solved.every((i) => s[i] === SOLVED[i]))!;
}

describe('randomCaseState', () => {
	it('always shows its case', () => {
		const random = seeded(1);
		for (const c of allCases) {
			for (let i = 0; i < 20; i++) {
				expect(caseOf(c.set, randomCaseState(c, random)), c.id).toBe(c);
			}
		}
	});

	// (states the algorithm may leave) x (turns of the top layer before it), for cases without
	// symmetry. The H perm looks the same from all sides, so there turns before and after are one.
	it.each([
		['pll-t', 4 * 4, 1600],
		['pll2-ua', 4 * 4, 1600],
		['pll-h', 4, 800],
		['pll2-adjacent', 48 * 4, 9600],
		['oll-5', 288 * 4, 15000],
		['oll2-sune', 288 * 4, 15000]
	])('%s: reaches all %i states', (caseId, states, draws) => {
		expect(tally(caseId, draws, (s) => s).size).toBe(states);
	});

	it('makes every state about equally likely', () => {
		const counts = [...tally('pll2-adjacent', 192 * 100, (s) => s).values()];
		expect(counts).toHaveLength(192);
		// 100 each on average, give or take 10: five times that never happens by chance.
		expect(Math.min(...counts)).toBeGreaterThan(50);
		expect(Math.max(...counts)).toBeLessThan(150);
	});

	it('leaves any legal last layer after F2L', () => {
		const slot = [12, 15, 23, 26, 29];
		const end = (s: string) => after('f2l-4', slot, s);
		const orientation = (s: string) => end(s).replace(/[^U]/g, '.');
		const corners = (s: string) => {
			const e = end(s);
			return [
				[8, 9, 20],
				[6, 18, 38],
				[0, 36, 47],
				[2, 45, 11]
			]
				.map((p) =>
					p
						.map((i) => e[i])
						.sort()
						.join('')
				)
				.join();
		};
		expect(tally('f2l-4', 4000, orientation).size).toBe(216);
		expect(tally('f2l-4', 1000, corners).size).toBe(24);
	});

	it('leaves the corners open after the edges of 2-look OLL', () => {
		const orientation = (s: string) => after('oll2-line', [1, 3, 5, 7], s).replace(/[^U]/g, '.');
		expect(tally('oll2-line', 2000, orientation).size).toBe(27);
	});
});

describe('caseScramble', () => {
	it('gives its case, 20 times for each of the 135 cases', { timeout: 60_000 }, () => {
		const random = seeded(3);
		let time = performance.now();
		min2phase.initFull();
		const startUp = performance.now() - time;

		const times: number[] = [];
		const lengths: number[] = [];
		expect(allCases).toHaveLength(135);
		for (const c of allCases) {
			const different = new Set<string>();
			for (let i = 0; i < 20; i++) {
				time = performance.now();
				const scramble = caseScramble(c, random);
				times.push(performance.now() - time);
				different.add(scramble);

				expect(caseOf(c.set, applyAlg(SOLVED, scramble)), `${c.id}: ${scramble}`).toBe(c);
				expect(scramble).toMatch(/^[URFDLB][2']?( [URFDLB][2']?)*$/);
				for (const alg of c.algs) expect(scramble).not.toContain(invertAlg(alg));

				const faces = parseAlg(scramble).map((m) => 'URFDLB'.indexOf(m.base));
				lengths.push(faces.length);
				faces.forEach((face, k) => {
					expect(face, scramble).not.toBe(faces[k - 1]);
					const axes = faces.slice(k, k + 3).map((f) => f % 3);
					expect(axes.length === 3 && new Set(axes).size === 1, scramble).toBe(false);
				});
			}
			// The H perm has only a few hundred scrambles, so now and then one comes back.
			expect(different.size, c.id).toBeGreaterThan(15);
		}
		// The solver needs at most 21 moves, after the 2 random ones.
		expect(Math.min(...lengths)).toBeGreaterThanOrEqual(15);
		expect(Math.max(...lengths)).toBeLessThanOrEqual(23);

		times.sort((a, b) => a - b);
		const at = (share: number) => times[Math.floor((times.length - 1) * share)].toFixed(1);
		console.info(
			`solver start-up ${startUp.toFixed(0)} ms; per scramble: median ${at(0.5)}, ` +
				`95% ${at(0.95)}, longest ${at(1)} ms; ` +
				`${(lengths.reduce((a, b) => a + b) / lengths.length).toFixed(1)} moves on average`
		);
	});

	it('uses crypto when no random is given', () => {
		const c = findCase('pll-y')!;
		expect(caseOf('pll', applyAlg(SOLVED, caseScramble(c)))).toBe(c);
	});

	it('throws instead of giving a scramble of another case', () => {
		// A case with an algorithm that belongs to another one: the check must stop it.
		const wrong = { ...findCase('oll-27')!, algs: findCase('oll-26')!.algs };
		expect(() => caseScramble(wrong, seeded(5))).toThrow('No scramble found for oll-27');
	});
});

describe('solution', () => {
	it.each([
		'',
		"R U R' U'",
		"M' U M E2 S r' z2",
		"D2 F2 U' B2 U L2 D' R2 B2 U2 F' L' B' D2 F L' U R D' z"
	])('solves the cube as it is held after "%s"', (alg) => {
		const state = applyAlg(SOLVED, alg);
		const moves = solution(state);
		expect(isSolved(applyAlg(state, moves))).toBe(true);
		expect(parseAlg(moves).length).toBeLessThanOrEqual(21);
		expect(moves).toMatch(/^[URFDLB2' ]*$/);
	});
});
