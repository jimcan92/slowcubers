import { describe, expect, it } from 'vitest';
import { applyAlg, parseAlg, SOLVED, turnHome } from './cube.ts';
import { caseOf } from './recognise.ts';
import { ALG_SETS, caseState, findCase, findSet, type AlgCase, type AlgSetId } from './sets.ts';

// The checks below are written out again on purpose, without help from recognise.ts, so that a
// mistake there cannot hide a mistake in the data.

const U_TURNS = ['', 'U', 'U2', "U'"];
const TOP = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const TOP_EDGES = [1, 3, 5, 7];
const TOP_LAYER = [...TOP, 9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47];
const TOP_CORNER_SIDES = [9, 11, 18, 20, 36, 38, 45, 47];
const LOWER = [...SOLVED].map((_, i) => i).filter((i) => !TOP_LAYER.includes(i));
const SLOT = [12, 15, 23, 26, 29];

const solvedAt = (state: string, stickers: number[]) =>
	stickers.every((i) => state[i] === SOLVED[i]);
const solvedAfterU = (state: string, stickers: number[]) =>
	U_TURNS.some((u) => solvedAt(applyAlg(state, u), stickers));

const twoLayers = (state: string) => solvedAt(state, LOWER);
const oriented = (state: string) => twoLayers(state) && solvedAt(state, TOP);
const all = [...LOWER, ...TOP_LAYER];

/** What must be solved before a case, and what its algorithms must have solved after it. */
function goals(c: AlgCase): { before: (s: string) => boolean; after: (s: string) => boolean } {
	const crossAndSlots = (s: string) =>
		solvedAt(
			s,
			LOWER.filter((i) => !SLOT.includes(i))
		);
	const edgesOriented = (s: string) => twoLayers(s) && solvedAt(s, TOP_EDGES);
	const cornersDone = (s: string) => oriented(s) && solvedAfterU(s, TOP_CORNER_SIDES);
	const solved = (s: string) => solvedAfterU(s, all);
	if (c.set === 'f2l') return { before: crossAndSlots, after: twoLayers };
	if (c.set === 'oll') return { before: twoLayers, after: oriented };
	if (c.set === 'pll') return { before: oriented, after: solved };
	if (c.set === 'oll2')
		return c.group === 'Edges'
			? { before: twoLayers, after: edgesOriented }
			: { before: edgesOriented, after: oriented };
	return c.group === 'Corners'
		? { before: oriented, after: cornersDone }
		: { before: cornersDone, after: solved };
}

/** All states reachable from solved with `moves`, one for each different `view` of a state. */
function reach(moves: string[], view: (state: string) => string): string[] {
	const seen = new Map([[view(SOLVED), SOLVED]]);
	// A Map also visits what is added while looping.
	for (const state of seen.values()) {
		for (const move of moves) {
			const next = applyAlg(state, move);
			if (!seen.has(view(next))) seen.set(view(next), next);
		}
	}
	return [...seen.values()];
}

const SEXY = "F R U R' U' F'";
const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";

const U_PERM = "M2 U M U2 M' U M2";

const orientations = reach(['U', SEXY, SUNE], (s) => s.replace(/[^U]/g, '.'));
const permutations = reach(['U', T_PERM, U_PERM], (s) => s);
/** The front-right pair anywhere in its slot or the top layer. */
const placements = reach(['U', "R U R'", "R U' R'", "F' U F", "F' U' F"], (s) => pairOf(s));

function pairOf(state: string): string {
	const pieces = [
		[8, 9, 20],
		[6, 18, 38],
		[0, 36, 47],
		[2, 45, 11],
		[29, 26, 15],
		[5, 10],
		[7, 19],
		[3, 37],
		[1, 46],
		[23, 12]
	];
	return pieces
		.map((p) => p.map((i) => state[i]).join(''))
		.map((p) => (['DFR', 'FR'].includes([...p].sort().join('')) ? p : '-'))
		.join(' ');
}

/** The ids of the cases these states show, each once; "none" for a state without a case. */
const shown = (set: AlgSetId, states: string[]) =>
	new Set(states.map((s) => caseOf(set, s)?.id ?? 'none'));
const idsOf = (set: AlgSetId) => findSet(set)!.cases.map((c) => c.id);

const allCases = ALG_SETS.flatMap((s) => s.cases);

describe('the sets', () => {
	it('have the right number of cases', () => {
		expect(ALG_SETS.map((s) => [s.id, s.cases.length])).toEqual([
			['oll', 57],
			['pll', 21],
			['f2l', 41],
			['oll2', 10],
			['pll2', 6]
		]);
	});

	it('have unique ids that start with the id of their set', () => {
		expect(new Set(allCases.map((c) => c.id)).size).toBe(135);
		for (const set of ALG_SETS) {
			for (const c of set.cases) {
				expect(c.set).toBe(set.id);
				expect(c.id).toMatch(new RegExp(`^${set.id}-[a-z0-9]+$`));
			}
		}
	});

	it('have one to four different, tidy algorithms per case', () => {
		for (const c of allCases) {
			expect(c.algs.length, c.id).toBeGreaterThanOrEqual(1);
			expect(c.algs.length, c.id).toBeLessThanOrEqual(4);
			expect(new Set(c.algs).size, c.id).toBe(c.algs.length);
			for (const alg of c.algs) {
				expect(alg).toMatch(/^\S+( \S+)*$/);
				expect(alg).not.toContain("2'");
				expect(parseAlg(alg).length).toBeGreaterThan(2);
			}
		}
	});

	it('can be searched by id', () => {
		expect(findSet('pll')?.label).toBe('PLL');
		expect(findSet('zbll')).toBeUndefined();
		expect(findCase('oll-21')?.name).toBe('OLL 21');
		expect(findCase('pll2-h')?.set).toBe('pll2');
		expect(findCase('oll-58')).toBeUndefined();
	});
});

describe.each(allCases.map((c) => [c.id, c] as const))('%s', (_, c) => {
	const picture = caseState(c);
	const { before, after } = goals(c);

	it('starts with the earlier steps solved, and its own not', () => {
		expect(turnHome(picture)).toBe(picture);
		expect(before(picture)).toBe(true);
		expect(after(picture)).toBe(false);
	});

	it.each(c.algs)('is solved as shown by %s', (alg) => {
		expect(after(turnHome(applyAlg(picture, alg)))).toBe(true);
	});

	it('is recognised with any turn of the top layer', () => {
		for (const u of U_TURNS) expect(caseOf(c.set, applyAlg(picture, u))).toBe(c);
	});
});

describe('the lists are complete', () => {
	const turnsOfSolved = U_TURNS.map((u) => applyAlg(SOLVED, u));

	it('OLL: all 216 orientations of a last layer', () => {
		expect(orientations).toHaveLength(216);
		const open = orientations.filter((s) => !oriented(s));
		expect(open).toHaveLength(215);
		expect(shown('oll', open)).toEqual(new Set(idsOf('oll')));
		expect(shown('oll2', open)).toEqual(new Set(idsOf('oll2')));
	});

	it('PLL: all 288 permutations of a last layer', () => {
		expect(permutations).toHaveLength(288);
		const open = permutations.filter((s) => !turnsOfSolved.includes(s));
		expect(open).toHaveLength(284);
		expect(shown('pll', open)).toEqual(new Set(idsOf('pll')));
		expect(shown('pll2', open)).toEqual(new Set(idsOf('pll2')));
	});

	it('F2L: all 150 placements of the pair in the slot or the top layer', () => {
		expect(placements).toHaveLength(150);
		const open = placements.filter((s) => !twoLayers(s));
		expect(open).toHaveLength(149);
		expect(shown('f2l', open)).toEqual(new Set(idsOf('f2l')));
	});

	it('states of one case differ only in what the case leaves open', () => {
		// So two cases that are really one cannot hide: count the classes without recognise.ts.
		const classes = (states: string[], view: (s: string) => string) =>
			new Set(states.map((s) => U_TURNS.map((u) => view(applyAlg(s, u))).sort()[0])).size;
		expect(classes(orientations, (s) => s.replace(/[^U]/g, '.'))).toBe(58);
		expect(classes(placements, pairOf)).toBe(42);
		const recolour = (s: string) =>
			['FRBL', 'RBLF', 'BLFR', 'LFRB']
				.map((to) => s.replace(/[FRBL]/g, (x) => to['FRBL'.indexOf(x)]))
				.map((t) => TOP_LAYER.map((i) => t[i]).join(''))
				.sort()[0];
		expect(classes(permutations, recolour)).toBe(22);
	});
});

describe('the groups', () => {
	it('of OLL fit the edges and corners', () => {
		for (const c of findSet('oll')!.cases) {
			const state = caseState(c);
			const edges = TOP_EDGES.filter((i) => state[i] === 'U').length;
			const corners = [0, 2, 6, 8].filter((i) => state[i] === 'U').length;
			expect(c.group === 'Dot', c.id).toBe(edges === 0);
			expect(c.group === 'Cross', c.id).toBe(edges === 4);
			expect(c.group === 'Corners oriented', c.id).toBe(corners === 4 && edges === 2);
		}
	});

	it('of PLL fit the corners', () => {
		const groups: Record<string, string> = {
			'pll2-adjacent': 'Adjacent corners',
			'pll2-diagonal': 'Opposite corners'
		};
		for (const c of findSet('pll')!.cases) {
			const corners = caseOf('pll2', caseState(c))!.id;
			expect(c.group, c.id).toBe(groups[corners] ?? 'Edges only');
		}
	});
});

describe('caseOf', () => {
	it('knows no case for a solved cube', () => {
		for (const { id } of ALG_SETS) {
			for (const u of U_TURNS) expect(caseOf(id, applyAlg(SOLVED, u))).toBeUndefined();
		}
	});

	it('needs the earlier steps solved', () => {
		const sune = caseState(findCase('oll-27')!);
		expect(caseOf('oll', sune)?.id).toBe('oll-27');
		expect(caseOf('oll', applyAlg(sune, 'D'))).toBeUndefined();
		expect(caseOf('oll', applyAlg(sune, 'M2'))).toBeUndefined();
		expect(caseOf('pll', sune)).toBeUndefined();
		expect(caseOf('f2l', sune)).toBeUndefined();
		// A pair missing from the back-left slot as well.
		const pair = caseState(findCase('f2l-4')!);
		expect(caseOf('f2l', pair)?.id).toBe('f2l-4');
		expect(caseOf('f2l', applyAlg(pair, "L U L'"))).toBeUndefined();
	});

	it('does a two-look set in order: edges first for OLL, corners first for PLL', () => {
		expect(caseOf('oll2', caseState(findCase('oll-45')!))?.id).toBe('oll2-line');
		expect(caseOf('oll2', caseState(findCase('oll-27')!))?.id).toBe('oll2-sune');
		expect(caseOf('pll2', caseState(findCase('pll-ja')!))?.id).toBe('pll2-adjacent');
		expect(caseOf('pll2', caseState(findCase('pll-z')!))?.id).toBe('pll2-z');
	});

	it('knows the well-known names', () => {
		const after = (set: AlgSetId, alg: string) => caseOf(set, applyAlg(SOLVED, alg))?.id;
		expect(after('pll', T_PERM)).toBe('pll-t');
		expect(after('oll2', "R U2 R' U' R U' R'")).toBe('oll2-sune'); // Sune backwards
		expect(after('oll2', "R U2 R' U' R U R' U' R U' R'")).toBe('oll2-h');
	});
});
