import { drawScramble } from '@jimcan92/tnoodle-rs';
import { describe, expect, it } from 'vitest';
import {
	applyAlg,
	formatAlg,
	invertAlg,
	isSolved,
	parseAlg,
	SOLVED,
	stateBefore,
	turnHome,
	type Move
} from './cube.ts';

/** 20 scrambles of 25 random face turns; the generator is seeded, so a failure can be repeated. */
function randomScrambles(): string[] {
	let seed = 20261225;
	const pick = (n: number) => {
		seed = (seed * 1103515245 + 12345) % 2 ** 31;
		return Math.floor((seed / 2 ** 31) * n);
	};
	return Array.from({ length: 20 }, () =>
		formatAlg(
			Array.from({ length: 25 }, () => ({
				base: 'URFDLB'[pick(6)],
				quarters: (1 + pick(3)) as Move['quarters']
			}))
		)
	);
}

/** Reads TNoodle's drawing of a 3x3 net into our sticker string. */
function drawnState(scramble: string): string {
	const letters: Record<string, string> = {
		'#ffffff': 'U',
		'#ff0000': 'R',
		'#00ff00': 'F',
		'#ffff00': 'D',
		'#ff8000': 'L',
		'#0000ff': 'B'
	};
	// The top left sticker of each face, in the order URFDLB.
	const corners = [
		[34, 2],
		[66, 34],
		[34, 34],
		[34, 66],
		[2, 34],
		[98, 34]
	];
	const stickers: string[] = [];
	for (const [rect] of drawScramble('333', scramble).matchAll(/<rect[^>]*>/g)) {
		const attribute = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(rect)![1];
		const [x, y] = [Number(attribute('x')), Number(attribute('y'))];
		const face = corners.findIndex(([l, t]) => x >= l && x < l + 30 && y >= t && y < t + 30);
		const [left, top] = corners[face];
		stickers[face * 9 + ((y - top) / 10) * 3 + (x - left) / 10] = letters[attribute('fill')];
	}
	return stickers.join('');
}

describe('parseAlg', () => {
	it('reads every kind of move', () => {
		expect(parseAlg("R U2  F' Rw r2 M' x y2 z' L2'")).toEqual([
			{ base: 'R', quarters: 1 },
			{ base: 'U', quarters: 2 },
			{ base: 'F', quarters: 3 },
			{ base: 'r', quarters: 1 },
			{ base: 'r', quarters: 2 },
			{ base: 'M', quarters: 3 },
			{ base: 'x', quarters: 1 },
			{ base: 'y', quarters: 2 },
			{ base: 'z', quarters: 3 },
			{ base: 'L', quarters: 2 }
		]);
		expect(parseAlg('')).toEqual([]);
	});

	it.each(['A', 'R3', "R''", "R'2", '(R', 'RU', 'Mw', 'rw', 'xw', 'm', 'X', 'R’', '2R'])(
		'throws on %s',
		(bad) => {
			expect(() => parseAlg(`U ${bad}`)).toThrow('Not a cube move');
		}
	);
});

describe('applyAlg', () => {
	it.each([
		["R U R' U'", 6],
		["R U R' U' R' F R2 U' R' U' R U R' F'", 2],
		["R U R' U R U2 R'", 6],
		["R U'", 63],
		['M E S', 4],
		['R', 4]
	])('%s comes back to solved after %i times, not sooner', (alg, times) => {
		let state = SOLVED;
		for (let i = 1; i <= times; i++) {
			state = applyAlg(state, alg);
			expect(turnHome(state) === SOLVED).toBe(i === times);
		}
	});

	// Checked on a scrambled cube: on a solved one many different moves look alike.
	const start = applyAlg(SOLVED, "R U2 F' L D B2 R' U F2 D'");
	it.each([
		['x', "R M' L'"],
		['y', "U E' D'"],
		['z', "F S B'"],
		['r', "R M'"],
		['l', 'L M'],
		['u', "U E'"],
		['d', 'D E'],
		['f', 'F S'],
		['b', "B S'"],
		['r', 'L x'],
		['u', 'D y'],
		['f', 'B z'],
		['Rw2', 'r2'],
		["Fw'", "f'"],
		["R2'", 'R2'],
		["x U x'", 'F'],
		["y R y'", 'B'],
		["z U z'", 'L']
	])('%s is %s', (a, b) => {
		expect(applyAlg(start, a)).toBe(applyAlg(start, b));
	});

	it('gives the same cube as the drawing of TNoodle', () => {
		expect(drawnState('')).toBe(SOLVED);
		for (const scramble of randomScrambles()) {
			expect(applyAlg(SOLVED, scramble), scramble).toBe(drawnState(scramble));
		}
	});
});

describe('invertAlg', () => {
	it('undoes an algorithm', () => {
		expect(invertAlg("R U2 F' Rw M' y")).toBe("y' M r' F U2 R'");
		for (const scramble of randomScrambles()) {
			expect(applyAlg(SOLVED, `${scramble} ${invertAlg(scramble)}`)).toBe(SOLVED);
		}
	});
});

describe('turnHome', () => {
	it('undoes any way of holding the cube', () => {
		const state = applyAlg(SOLVED, "R U F' D2 L");
		for (const rotation of ['', 'x', "y'", 'z2', 'x y', "z' y2", "x2 y'"]) {
			expect(turnHome(applyAlg(state, rotation))).toBe(state);
		}
	});

	it('throws on something that is not a cube', () => {
		expect(() => turnHome('U'.repeat(54))).toThrow('Not a cube state');
	});
});

describe('stateBefore', () => {
	it('is a state with its centres home that the algorithm solves as it is held', () => {
		for (const alg of ["R U R' U'", "y F R U R' U' F'", "x' R U' R' D z", "r U R' U'", "M' U M'"]) {
			const before = stateBefore(alg);
			expect(turnHome(before)).toBe(before);
			expect(turnHome(applyAlg(before, alg))).toBe(SOLVED);
		}
	});

	it('leads to the given end', () => {
		const end = applyAlg(SOLVED, "R2 U F'");
		expect(turnHome(applyAlg(stateBefore("y r U R' x", end), "y r U R' x"))).toBe(end);
	});
});

describe('isSolved', () => {
	it('is true however the cube is held, also after slices that add up to a turn', () => {
		for (const alg of ['', "x y'", 'z2', "R M' L'", "r L' x2"]) {
			expect(isSolved(applyAlg(SOLVED, alg)), alg).toBe(true);
		}
		for (const alg of ['U', 'M', "R U R' U'", 'M2 E2 S2']) {
			expect(isSolved(applyAlg(SOLVED, alg)), alg).toBe(false);
		}
	});
});
