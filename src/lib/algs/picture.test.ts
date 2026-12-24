import { describe, expect, it } from 'vitest';
import { applyAlg, SOLVED } from './cube.ts';
import { draw, pictureOf, pieceMoves, type Paint, type Picture } from './picture.ts';
import { stepOf } from './recognise.ts';
import { ALG_SETS, caseState, findCase, findSet, type AlgSetId } from './sets.ts';

const picture = (id: string) => pictureOf(findCase(id)!);
const cases = (set: AlgSetId) => findSet(set)!.cases;
const all = ALG_SETS.flatMap((s) => s.cases);

function count(p: Picture, paint: Paint): number {
	return p.stickers.filter((s) => s.paint === paint).length;
}

/** The paints of a picture by the middle of each sticker, after turning it by `degrees` clockwise. */
function byPlace(p: Picture, degrees = 0): Record<string, Paint> {
	const a = (degrees * Math.PI) / 180;
	const [cos, sin] = [Math.cos(a), Math.sin(a)];
	return Object.fromEntries(
		p.stickers.map((s) => {
			const x = s.corners.reduce((sum, c) => sum + c[0], 0) / 4;
			const y = s.corners.reduce((sum, c) => sum + c[1], 0) / 4;
			const place = [x * cos - y * sin, x * sin + y * cos].map((v) => (v + 0).toFixed(2));
			return [place.join().replaceAll('-0.00', '0.00'), s.paint];
		})
	);
}

/** The rows of a picture from above: back strip, top with left and right strips, front strip. */
function rows(p: Picture): string[] {
	const at = new Map(
		p.stickers.map((s) => [s.at, s.paint === 'other' ? '-' : s.paint === 'any' ? '?' : s.paint])
	);
	const line = (...stickers: number[]) => stickers.map((i) => at.get(i)).join('');
	return [
		line(47, 46, 45),
		line(36, 0, 1, 2, 11),
		line(37, 3, 4, 5, 10),
		line(38, 6, 7, 8, 9),
		line(18, 19, 20)
	];
}

describe('the picture of every case', () => {
	it('differs from all others of its set', () => {
		for (const set of ALG_SETS) {
			const seen = new Set(set.cases.map((c) => JSON.stringify(byPlace(pictureOf(c)))));
			expect(seen.size, set.id).toBe(set.cases.length);
		}
	});

	it('has every sticker and arrow inside its frame', () => {
		for (const c of all) {
			const p = pictureOf(c);
			expect(p.stickers).toHaveLength(c.set === 'f2l' ? 27 : 21);
			const points = [
				...p.body,
				...p.stickers.flatMap((s) => s.corners),
				...p.arrows.flatMap((a) => [a.from, a.to, ...a.heads.flat()])
			];
			for (const v of points.flat()) expect(Math.abs(v)).toBeLessThanOrEqual(p.size);
		}
	});
});

describe('from above', () => {
	// If one sticker were in the wrong place, a turn would not look like a turn.
	it('turns clockwise with the top layer', () => {
		for (const c of all.filter((c) => c.set !== 'f2l')) {
			const step = stepOf(c);
			const state = caseState(c);
			expect(byPlace(draw(applyAlg(state, 'U'), step))).toEqual(byPlace(draw(state, step), 90));
		}
	});

	it('has yellow on top, green in front, orange right, red left and blue at the back', () => {
		expect(rows(draw(SOLVED, 'permute'))).toEqual(['BBB', 'LUUUR', 'LUUUR', 'LUUUR', 'FFF']);
	});
});

describe('OLL', () => {
	it('shows the nine yellow stickers and nothing else in colour', () => {
		for (const c of [...cases('oll'), ...cases('oll2').filter((c) => c.group === 'Corners')]) {
			const p = pictureOf(c);
			expect(count(p, 'U'), c.id).toBe(9);
			expect(count(p, 'other'), c.id).toBe(12);
			expect(p.arrows).toEqual([]);
		}
	});

	it('is right for cases everybody knows', () => {
		// Sune: one yellow corner, at the front left; the others look to the front, right and back.
		expect(rows(picture('oll-27'))).toEqual(['U--', '--U-U', '-UUU-', '-UU--', '--U']);
		// The T with a bar.
		expect(rows(picture('oll-45'))).toEqual(['-U-', 'U--U-', '-UUU-', 'U--U-', '-U-']);
	});

	it('leaves the corners open while the edges are done', () => {
		for (const c of cases('oll2').filter((c) => c.group === 'Edges')) {
			const p = pictureOf(c);
			expect(count(p, 'any'), c.id).toBe(12);
			expect(count(p, 'U'), c.id).toBe(5);
			expect(count(p, 'other'), c.id).toBe(4);
		}
		expect(rows(picture('oll2-line'))).toEqual(['?U?', '??-??', '-UUU-', '??-??', '?U?']);
	});
});

describe('PLL', () => {
	const PLACE: Record<number, string> = {
		0: 'back left',
		1: 'back',
		2: 'back right',
		3: 'left',
		5: 'right',
		6: 'front left',
		7: 'front',
		8: 'front right'
	};
	/** Cycles of pieces, each from its lowest place. */
	function cycles(id: string): number[][] {
		const c = findCase(id)!;
		const next = new Map(pieceMoves(caseState(c), stepOf(c)));
		const found: number[][] = [];
		for (const start of next.keys()) {
			if (found.flat().includes(start)) continue;
			const cycle = [start];
			for (let at = next.get(start)!; at !== start; at = next.get(at)!) cycle.push(at);
			found.push(cycle);
		}
		return found;
	}
	/** Such as "corners 3, edges 3": how many pieces of each kind go round. */
	const shape = (id: string) =>
		cycles(id)
			.map((c) => `${[0, 2, 6, 8].includes(c[0]) ? 'corners' : 'edges'} ${c.length}`)
			.join(', ');

	it.each([
		['edges 3', ['ua', 'ub']],
		['edges 2, edges 2', ['h', 'z']],
		['corners 3', ['aa', 'ab']],
		['corners 2, corners 2', ['e']],
		['corners 2, edges 2', ['t', 'f', 'ja', 'jb', 'ra', 'rb', 'v', 'y', 'na', 'nb']],
		['corners 3, edges 3', ['ga', 'gb', 'gc', 'gd']]
	])('has the arrows of %s', (expected, names) => {
		for (const name of names) expect(shape(`pll-${name}`), name).toBe(expected);
	});

	it('shows T, H and Ua as cubers know them', () => {
		const words = (id: string) => cycles(id).map((c) => c.map((at) => PLACE[at]).sort());
		expect(words('pll-t')).toEqual([
			['back right', 'front right'],
			['left', 'right']
		]);
		expect(words('pll-h')).toEqual([
			['left', 'right'],
			['back', 'front']
		]);
		expect(cycles('pll-ua')).toEqual([[5, 1, 3]]);
		expect(rows(picture('pll-t'))).toEqual(['BBR', 'LUUUF', 'RUUUL', 'LUUUB', 'FFR']);
	});

	it('draws a swap as one arrow with two heads', () => {
		const heads = (id: string) => picture(id).arrows.map((a) => a.heads.length);
		expect(heads('pll-t')).toEqual([2, 2]);
		expect(heads('pll-ua')).toEqual([1, 1, 1]);
	});

	it('points at the place where a piece goes', () => {
		// Front right to back right and back: straight along the right side.
		const [swap] = picture('pll2-adjacent').arrows;
		expect([swap.from[0], swap.to[0]]).toEqual([1, 1]);
		const tips = swap.heads.map(([tip]) => tip);
		expect(tips.map(([x]) => x)).toEqual([1, 1]);
		expect(tips.map(([, y]) => Math.sign(y)).sort()).toEqual([-1, 1]);
	});

	it('leaves the edges open while the corners are done', () => {
		for (const c of cases('pll2').filter((c) => c.group === 'Corners')) {
			const p = pictureOf(c);
			expect(count(p, 'any'), c.id).toBe(4);
			expect(count(p, 'U'), c.id).toBe(9);
			expect(p.arrows, c.id).toHaveLength(1);
		}
		expect(count(picture('pll2-ua'), 'any')).toBe(0);
	});
});

describe('F2L', () => {
	/** Two stickers of one piece share an edge of the cube, so two corners of each are close by. */
	it('puts the stickers of a piece next to each other', () => {
		const at = new Map(picture('f2l-1').stickers.map((s) => [s.at, s.corners]));
		const touching = (a: number, b: number) =>
			at.get(a)!.filter((p) => at.get(b)!.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.2));
		const PAIRS = [
			[5, 10],
			[7, 19],
			[23, 12],
			[2, 11],
			[6, 18],
			[26, 15],
			[8, 9],
			[9, 20],
			[20, 8]
		];
		for (const [a, b] of PAIRS) {
			expect(touching(a, b), `${a} ${b}`).toHaveLength(2);
			expect(touching(b, a), `${b} ${a}`).toHaveLength(2);
		}
	});

	it('shows the front at the left, the right side at the right and the top above', () => {
		const p = draw(SOLVED, 'f2l');
		const middle = (paint: Paint, axis: 0 | 1) => {
			const points = p.stickers.filter((s) => s.paint === paint).flatMap((s) => s.corners);
			return points.reduce((sum, c) => sum + c[axis], 0) / points.length;
		};
		expect(middle('F', 0)).toBeLessThan(-0.5);
		expect(middle('R', 0)).toBeGreaterThan(0.5);
		expect(middle('U', 1)).toBeLessThan(-0.5);
	});

	it('colours the pair, the cross and the solved slots, and no piece of the last layer', () => {
		for (const c of cases('f2l')) {
			const p = pictureOf(c);
			const at = new Map(p.stickers.map((s) => [s.at, s.paint]));
			// The centre tells which side is up.
			expect(at.get(4), c.id).toBe('U');
			expect(count(p, 'U'), c.id).toBe(1);
			for (const i of [21, 22, 24, 25]) expect(at.get(i), c.id).toBe('F');
			for (const i of [13, 14, 16, 17]) expect(at.get(i), c.id).toBe('R');
			// What is left can only be the pair: at most three stickers of its corner and two of its edge.
			const pair = p.stickers.filter(
				(s) => s.paint !== 'other' && ![4, 21, 22, 24, 25, 13, 14, 16, 17].includes(s.at)
			);
			expect(pair.length, c.id).toBeGreaterThanOrEqual(2);
			expect(pair.length, c.id).toBeLessThanOrEqual(5);
			expect(count(p, 'any'), c.id).toBe(0);
		}
	});

	it('is right for the case of "U R U\' R\'"', () => {
		// The corner above its slot with white in front, the edge beside it at the right.
		const at = new Map(picture('f2l-1').stickers.map((s) => [s.at, s.paint]));
		expect([20, 8, 9].map((i) => at.get(i))).toEqual(['D', 'F', 'R']);
		expect([5, 10].map((i) => at.get(i))).toEqual(['F', 'R']);
		expect([23, 26, 12, 15].map((i) => at.get(i))).toEqual(['other', 'other', 'other', 'other']);
	});
});
