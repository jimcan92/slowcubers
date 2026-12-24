import { applyAlg, SOLVED } from './cube.ts';
import { caseState, findSet, type AlgCase, type AlgSetId } from './sets.ts';

/** What one algorithm does. The two-look sets hold the cases of two steps, done in this order. */
export type Step = 'f2l' | 'orient-edges' | 'orient' | 'permute-corners' | 'permute';

const STEPS: Record<AlgSetId, Step[]> = {
	f2l: ['f2l'],
	oll: ['orient'],
	pll: ['permute'],
	oll2: ['orient-edges', 'orient'],
	pll2: ['permute-corners', 'permute']
};

export function stepOf(c: AlgCase): Step {
	const steps = STEPS[c.set];
	const first = c.set === 'oll2' ? 'Edges' : 'Corners';
	return steps.length === 1 || c.group === first ? steps[0] : steps[1];
}

const U_TURNS = ['', 'U', 'U2', "U'"];
/** The sides, in the order their stickers go round the top layer. */
const SIDES = 'FRBL';
/** The top row of each side in that order, left to right, so a U turn shifts it by 3. */
const RING = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38];
/** The stickers of the front-right slot: its corner (F, R, D) and its edge (F, R). */
const SLOT = [26, 15, 29, 23, 12];
/** Everything outside the top layer. */
const LOWER = [...SOLVED].map((_, i) => i).filter((i) => i > 8 && !RING.includes(i));

const isSolvedAt = (state: string, stickers: number[]) =>
	stickers.every((i) => state[i] === SOLVED[i]);

/** Every way the ring reads when the top layer is turned. */
const shifts = (ring: string[]) => [0, 3, 6, 9].map((k) => [...ring.slice(k), ...ring.slice(0, k)]);

const smallest = (keys: string[]) => keys.reduce((a, b) => (a < b ? a : b));

/** Which side stickers of the top layer show the top colour. That fixes the stickers on top too. */
function orientationKey(state: string, keep: (i: number) => boolean): string {
	const ring = RING.map((s, i) => (keep(i) && state[s] === 'U' ? 'U' : '.'));
	return smallest(shifts(ring).map((r) => r.join('')));
}

/** How the side stickers of the top layer relate to each other, whatever turn is left after. */
function permutationKey(state: string, keep: (i: number) => boolean): string {
	const ring = RING.map((s) => state[s]);
	return smallest(
		shifts(ring).map((r) => {
			const first = SIDES.indexOf(r[0]);
			return r.map((c, i) => (keep(i) ? (SIDES.indexOf(c) - first + 4) % 4 : '.')).join('');
		})
	);
}

/** The pieces of the cube as groups of stickers, by their place on a solved one (URFDLB order). */
export const CORNERS = [
	[8, 9, 20],
	[6, 18, 38],
	[0, 36, 47],
	[2, 45, 11],
	[29, 26, 15]
];
export const EDGES = [
	[5, 10],
	[7, 19],
	[3, 37],
	[1, 46],
	[23, 12]
];

/** Where the corner and the edge of the front-right slot are; all other pieces are blanked out. */
function pairKey(state: string): string {
	const masked = Array<string>(54).fill('.');
	for (const piece of [...CORNERS, ...EDGES]) {
		const colours = piece.map((i) => state[i]).sort();
		if (['DFR', 'FR'].includes(colours.join(''))) for (const i of piece) masked[i] = state[i];
	}
	return smallest(U_TURNS.map((u) => applyAlg(masked.join(''), u)));
}

const isCorner = (i: number) => i % 3 !== 1;
const isEdge = (i: number) => i % 3 === 1;
const all = () => true;

/** What a step sees of a state, or undefined if what it takes as solved is not. */
function keyOf(step: Step, state: string): string | undefined {
	if (step === 'f2l') {
		const others = LOWER.filter((i) => !SLOT.includes(i));
		return state[4] === 'U' && isSolvedAt(state, others) ? pairKey(state) : undefined;
	}
	if (state[4] !== 'U' || !isSolvedAt(state, LOWER)) return undefined;
	if (step === 'orient-edges') return orientationKey(state, isEdge);
	if (step === 'orient') return orientationKey(state, all);
	if (!state.startsWith('UUUUUUUUU')) return undefined;
	return permutationKey(state, step === 'permute-corners' ? isCorner : all);
}

const lookups = new Map<AlgSetId, Map<string, AlgCase>>();

function lookup(set: AlgSetId): Map<string, AlgCase> {
	let found = lookups.get(set);
	if (!found) {
		found = new Map();
		for (const c of findSet(set)!.cases) {
			const step = stepOf(c);
			const key = `${step} ${keyOf(step, caseState(c))}`;
			const same = found.get(key);
			if (same) throw new Error(`${c.id} is the same case as ${same.id}`);
			found.set(key, c);
		}
		lookups.set(set, found);
	}
	return found;
}

/**
 * The case of `set` that a state (centres home) shows, or undefined. It ignores what the step
 * leaves open, any turn of the top layer and, when permuting, the turn left after it.
 */
export function caseOf(set: AlgSetId, state: string): AlgCase | undefined {
	for (const step of STEPS[set]) {
		const key = keyOf(step, state);
		// A two-look set goes on to its second step when the first has nothing left to do.
		const found = key && lookup(set).get(`${step} ${key}`);
		if (found) return found;
	}
	return undefined;
}
