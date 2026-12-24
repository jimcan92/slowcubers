import min2phase from '#lib/vendor/min2phase/min2phase.js';
import {
	applyAlg,
	FACES,
	formatAlg,
	invertAlg,
	parseAlg,
	SOLVED,
	stateBefore,
	turnHome,
	type Move
} from './cube.ts';
import { cryptoRandom, randomInt, shuffled, type Random } from './random.ts';
import { caseOf, stepOf, type Step } from './recognise.ts';
import type { AlgCase } from './sets.ts';

/** The last-layer places, clockwise: their stickers, the one on top first, then clockwise. */
const CORNERS = [
	[8, 9, 20], // front right
	[6, 18, 38], // front left
	[0, 36, 47], // back left
	[2, 45, 11] // back right
];
const EDGES = [
	[7, 19], // front
	[3, 37], // left
	[1, 46], // back
	[5, 10] // right
];
const U_TURNS = ['', 'U', 'U2', "U'"];
const IN_PLACE = [0, 1, 2, 3];
/** Some PLL cases are so near to solved that the solver often finds only 9 to 14 moves. */
const MIN_LENGTH = 15;
/** Most starts are fine for most cases, but only one in five for the H perm. */
const TRIES = 100;

type LastLayer = {
	/** corners[i] is the piece at place i, and twists[i] how far it is turned. Same for edges. */
	corners: number[];
	twists: number[];
	edges: number[];
	flips: number[];
};

function build(layer: LastLayer): string {
	const state = [...SOLVED];
	const put = (places: number[][], pieces: number[], turns: number[]) =>
		places.forEach((place, i) =>
			place.forEach((_, k) => {
				state[place[(k + turns[i]) % place.length]] = SOLVED[places[pieces[i]][k]];
			})
		);
	put(CORNERS, layer.corners, layer.twists);
	put(EDGES, layer.edges, layer.flips);
	return state.join('');
}

function isOdd(order: number[]): boolean {
	let odd = false;
	for (let i = 0; i < order.length; i++)
		for (let j = i + 1; j < order.length; j++) if (order[i] > order[j]) odd = !odd;
	return odd;
}

/** A random order that a cube can have together with `corners`: both odd or both even. */
function edgesFor(corners: number[], random: Random): number[] {
	const edges = shuffled(IN_PLACE, random);
	// Swapping two pairs up every odd order with an even one, so all stay equally likely.
	if (isOdd(edges) !== isOdd(corners)) [edges[0], edges[1]] = [edges[1], edges[0]];
	return edges;
}

/** Four random turns of a piece with `sides` sides. On a real cube they add up to whole ones. */
function randomTurns(sides: 2 | 3, random: Random): number[] {
	const turns = [0, 1, 2].map(() => randomInt(sides, random));
	const sum = turns[0] + turns[1] + turns[2];
	return [...turns, (sides - (sum % sides)) % sides];
}

/** A uniformly random state among those an algorithm of this step may leave behind. */
function randomEnd(step: Step, random: Random): string {
	const turn = U_TURNS[randomInt(4, random)];
	if (step === 'permute') return applyAlg(SOLVED, turn);

	const none = [0, 0, 0, 0];
	if (step === 'permute-corners') {
		// Even orders of the edges with solved corners; the turn then moves both.
		const edges = edgesFor(IN_PLACE, random);
		return applyAlg(build({ corners: IN_PLACE, twists: none, edges, flips: none }), turn);
	}
	const corners = shuffled(IN_PLACE, random);
	return build({
		corners,
		twists: step === 'orient' ? none : randomTurns(3, random),
		edges: edgesFor(corners, random),
		flips: step === 'f2l' ? randomTurns(2, random) : none
	});
}

/** A random state that shows this case: everything the case leaves open differs each time. */
export function randomCaseState(c: AlgCase, random: Random = cryptoRandom): string {
	const before = stateBefore(c.algs[0], randomEnd(stepOf(c), random));
	return applyAlg(before, U_TURNS[randomInt(4, random)]);
}

/** Moves that solve `state`. If `notLast` (0 UD, 1 RL, 2 FB) is given, the last is not on that axis. */
function solve(state: string, notLast?: number): string {
	const found = new min2phase.Search().solution(state, 21, 1e9, 0, 0, undefined, notLast);
	if (found.startsWith('Error')) throw new Error(`Solver: ${found}`);
	return found;
}

/** Moves that solve any state, for the cube as it is held: slice moves may have moved its centres. */
export function solution(state: string): string {
	const moves = parseAlg(solve(turnHome(state)));
	// The solver names a face by its colour; here it is the one where that centre is now.
	const face = (colour: string) => [...FACES].find((_, i) => state[i * 9 + 4] === colour) ?? colour;
	return formatAlg(moves.map((m) => ({ ...m, base: face(m.base) })));
}

/** Two moves on different faces. */
function randomStart(random: Random): { alg: string; lastFace: number } {
	const first = randomInt(6, random);
	const lastFace = (first + 1 + randomInt(5, random)) % 6;
	const moves = [first, lastFace].map((face) => ({
		base: FACES[face],
		quarters: (1 + randomInt(3, random)) as Move['quarters']
	}));
	return { alg: formatAlg(moves), lastFace };
}

/**
 * A scramble (face turns only) that gives this case on a solved cube. It starts with two random
 * moves and the solver finds the rest, so it differs each time.
 */
export function caseScramble(c: AlgCase, random: Random = cryptoRandom): string {
	const toState = invertAlg(solve(randomCaseState(c, random)));
	const backwards = c.algs.map(invertAlg);
	for (let i = 0; i < TRIES; i++) {
		const start = randomStart(random);
		const target = applyAlg(SOLVED, `${invertAlg(start.alg)} ${toState}`);
		// The rest is this solution backwards, so its last move is the one that follows the start.
		const rest = invertAlg(solve(target, start.lastFace % 3));
		const scramble = `${start.alg} ${rest}`;
		// Now and then the solver finds the algorithm itself, or something hardly longer.
		if (parseAlg(scramble).length < MIN_LENGTH) continue;
		if (backwards.some((alg) => scramble.includes(alg))) continue;
		// Never show a scramble that gives something else, whatever went wrong.
		if (caseOf(c.set, applyAlg(SOLVED, scramble)) === c) return scramble;
	}
	throw new Error(`No scramble found for ${c.id}`);
}
