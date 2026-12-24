/**
 * A small 3x3 model. A state is a string of 54 stickers, face after face in the order URFDLB, each
 * face read row by row as in Kociemba's solver, so a state can go straight to min2phase. Each letter
 * names the face the sticker belongs to on a solved cube.
 */

export const FACES = 'URFDLB';
export const SOLVED = [...FACES].map((f) => f.repeat(9)).join('');

/** A move: its letter (lowercase = wide) and how many quarter turns clockwise. */
export type Move = { base: string; quarters: 1 | 2 | 3 };

export type Vec = [number, number, number];
export type Axis = 'x' | 'y' | 'z';

// x points to R, y to U, z to F. A quarter turn, clockwise seen from that side.
const QUARTER: Record<Axis, (v: Vec) => Vec> = {
	x: ([x, y, z]) => [x, z, -y],
	y: ([x, y, z]) => [-z, y, x],
	z: ([x, y, z]) => [y, -x, z]
};
export const AXES: Axis[] = ['x', 'y', 'z'];

/** For every letter: the axis, the quarter turns about it, and the layers (-1, 0, 1) that move. */
export const TURNS: Record<string, [Axis, 1 | 3, number[]]> = {
	R: ['x', 1, [1]],
	M: ['x', 3, [0]], // M follows L
	L: ['x', 3, [-1]],
	U: ['y', 1, [1]],
	E: ['y', 3, [0]], // E follows D
	D: ['y', 3, [-1]],
	F: ['z', 1, [1]],
	S: ['z', 1, [0]], // S follows F
	B: ['z', 3, [-1]],
	r: ['x', 1, [0, 1]],
	l: ['x', 3, [-1, 0]],
	u: ['y', 1, [0, 1]],
	d: ['y', 3, [-1, 0]],
	f: ['z', 1, [0, 1]],
	b: ['z', 3, [-1, 0]],
	x: ['x', 1, [-1, 0, 1]],
	y: ['y', 1, [-1, 0, 1]],
	z: ['z', 1, [-1, 0, 1]]
};

/** Where the sticker in row r, column c of a face sits (-1, 0, 1 per axis), and where it looks. */
const FACE_GRID: [Vec, (r: number, c: number) => Vec][] = [
	[[0, 1, 0], (r, c) => [c - 1, 1, r - 1]], // U
	[[1, 0, 0], (r, c) => [1, 1 - r, 1 - c]], // R
	[[0, 0, 1], (r, c) => [c - 1, 1 - r, 1]], // F
	[[0, -1, 0], (r, c) => [c - 1, -1, 1 - r]], // D
	[[-1, 0, 0], (r, c) => [-1, 1 - r, c - 1]], // L
	[[0, 0, -1], (r, c) => [1 - c, 1 - r, -1]] // B
];

/** Every sticker in the order of a state: the place of its piece, and where it looks. */
export const STICKERS = FACE_GRID.flatMap(([normal, at]) =>
	Array.from({ length: 9 }, (_, i) => ({ normal, at: at(Math.floor(i / 3), i % 3) }))
);

// "+ 0" turns -0 into 0, which would print differently.
const stickerKey = (at: Vec, normal: Vec) => [...at, ...normal].map((v) => v + 0).join();
const STICKER_INDEX = new Map(STICKERS.map((s, i) => [stickerKey(s.at, s.normal), i]));

/** For each letter and 1 to 3 quarter turns: sources[i] is where the sticker that ends at i was. */
const SOURCES = new Map<string, number[]>();
for (const [base, [axis, turns, layers]] of Object.entries(TURNS)) {
	for (const quarters of [1, 2, 3]) {
		const sources: number[] = [];
		STICKERS.forEach((sticker, from) => {
			let { at, normal } = sticker;
			if (layers.includes(at[AXES.indexOf(axis)])) {
				for (let k = 0; k < (turns * quarters) % 4; k++) {
					at = QUARTER[axis](at);
					normal = QUARTER[axis](normal);
				}
			}
			sources[STICKER_INDEX.get(stickerKey(at, normal))!] = from;
		});
		SOURCES.set(base + quarters, sources);
	}
}

/** Read an algorithm. Moves are separated by spaces; anything that is not a move throws. */
export function parseAlg(alg: string): Move[] {
	return alg
		.split(/\s+/)
		.filter(Boolean)
		.map((token) => {
			const m = /^(?:([URFDLB])(w?)|([urfdlbMESxyz]))(2?)('?)$/.exec(token);
			if (!m) throw new Error(`Not a cube move: ${token}`);
			const base = m[3] ?? (m[2] ? m[1].toLowerCase() : m[1]);
			return { base, quarters: m[4] ? 2 : m[5] ? 3 : 1 };
		});
}

export function formatAlg(moves: Move[]): string {
	return moves.map((m) => m.base + ['', '', '2', "'"][m.quarters]).join(' ');
}

/** The move that undoes `move`. */
export function invertMove({ base, quarters }: Move): Move {
	return { base, quarters: (4 - quarters) as Move['quarters'] };
}

/** The algorithm that undoes `alg`. */
export function invertAlg(alg: string): string {
	return formatAlg(parseAlg(alg).reverse().map(invertMove));
}

/** The state after doing `alg` on `state`. */
export function applyAlg(state: string, alg: string): string {
	for (const { base, quarters } of parseAlg(alg)) {
		let next = '';
		for (const from of SOURCES.get(base + quarters)!) next += state[from];
		state = next;
	}
	return state;
}

/** The 24 ways to hold a cube, as rotations. */
const ROTATIONS = ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((tilt) =>
	['', 'y', 'y2', "y'"].map((spin) => `${tilt} ${spin}`.trim())
);

/** Every face has one colour, whichever way the cube is held. */
export function isSolved(state: string): boolean {
	return [...state].every((colour, i) => colour === state[i - (i % 9)]);
}

function centresHome(state: string): boolean {
	return [...FACES].every((f, i) => state[i * 9 + 4] === f);
}

/** The same cube, turned as a whole so that every centre is on its own face. */
export function turnHome(state: string): string {
	for (const rotation of ROTATIONS) {
		const turned = applyAlg(state, rotation);
		if (centresHome(turned)) return turned;
	}
	throw new Error('Not a cube state');
}

/**
 * The state, centres home, from which `alg` gives `end` (which may then be held another way up).
 * Turning the cube home after the inverse is not the same: for "y F R ..." it would give a state
 * that needs no y, so the algorithm would not solve its own picture.
 */
export function stateBefore(alg: string, end: string = SOLVED): string {
	const inverse = invertAlg(alg);
	for (const rotation of ROTATIONS) {
		const state = applyAlg(end, `${rotation} ${inverse}`);
		if (centresHome(state)) return state;
	}
	throw new Error('Not a cube state');
}
