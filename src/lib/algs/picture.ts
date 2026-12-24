import { applyAlg, SOLVED } from './cube.ts';
import { CORNERS, EDGES, stepOf, type Step } from './recognise.ts';
import { caseState, type AlgCase } from './sets.ts';

/** How a sticker is drawn: in its colour, as "not this one", or as "may be anything" (fainter). */
export type Paint = 'U' | 'R' | 'F' | 'D' | 'L' | 'B' | 'other' | 'any';

type Point = [number, number];

export interface Sticker {
	/** Its place in the state (see cube.ts). */
	at: number;
	paint: Paint;
	corners: Point[];
}

/** Where pieces go. A swap is one arrow with two heads. */
export interface Arrow {
	from: Point;
	to: Point;
	heads: Point[][];
}

/** A drawing in units of one sticker, with the middle of the cube (or its front corner) at 0,0. */
export interface Picture {
	/** Half the width and height. */
	size: number;
	body: Point[];
	stickers: Sticker[];
	arrows: Arrow[];
}

/** Which piece a sticker of the top layer or the front-right slot is on. */
const PIECE = new Map([...CORNERS, ...EDGES].flatMap((piece) => piece.map((at) => [at, piece])));
const isCorner = (at: number) => CORNERS.includes(PIECE.get(at) ?? []);
const coloursAt = (state: string, piece: number[]) =>
	piece
		.map((at) => state[at])
		.sort()
		.join('');

function paintOf(state: string, step: Step, at: number): Paint {
	const colour = state[at] as Paint;
	const piece = PIECE.get(at);
	// Centres, the cross and the other slots. The front-right slot is solved after F2L.
	if (!piece || (step !== 'f2l' && piece[0] > 8)) return colour;
	if (step === 'f2l') return coloursAt(state, piece).includes('U') ? 'other' : colour;
	if (step === 'orient-edges' && isCorner(at)) return 'any';
	if (step === 'orient-edges' || step === 'orient') return colour === 'U' ? 'U' : 'other';
	// Everything on top is yellow by now.
	return step === 'permute-corners' && at > 8 && !isCorner(at) ? 'any' : colour;
}

/** The paint of all 54 stickers, for a cube that can be turned to any side. */
export const paintsOf = (state: string, step: Step): Paint[] =>
	[...state].map((_, at) => paintOf(state, step, at));

/** The space between a sticker and the edge of its cell. */
const GAP = 0.07;
/** How deep the strips at the sides are. */
const STRIP = 0.42;

const box = (x: number, y: number, w: number, h: number): Point[] => [
	[x + GAP, y + GAP],
	[x + w - GAP, y + GAP],
	[x + w - GAP, y + h - GAP],
	[x + GAP, y + h - GAP]
];

/** The top layer from above, front at the bottom: the top face and a strip for each side. */
const FROM_ABOVE = new Map<number, Point[]>([
	...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((at): [number, Point[]] => [
		at,
		box((at % 3) - 1.5, Math.floor(at / 3) - 1.5, 1, 1)
	]),
	...[0, 1, 2].flatMap((i): [number, Point[]][] => [
		[18 + i, box(i - 1.5, 1.5, 1, STRIP)],
		// The right side reads from front to back, the back from right to left.
		[9 + i, box(1.5, 0.5 - i, STRIP, 1)],
		[45 + i, box(0.5 - i, -1.5 - STRIP, 1, STRIP)],
		[36 + i, box(-1.5 - STRIP, i - 1.5, STRIP, 1)]
	])
]);

const ABOVE_SIZE = 1.5 + STRIP;
const ABOVE_BODY: Point[] = [
	[-ABOVE_SIZE, -ABOVE_SIZE],
	[ABOVE_SIZE, -ABOVE_SIZE],
	[ABOVE_SIZE, ABOVE_SIZE],
	[-ABOVE_SIZE, ABOVE_SIZE]
];

/** How far one sticker goes sideways on a cube seen from its corner; it goes up or down by half. */
const X = Math.sqrt(3) / 2;
/** Top, front and right face: the corner where each starts, one column on, and one row on. */
const FACES_3D: [first: number, start: Point, column: Point, row: Point][] = [
	[0, [0, -3], [X, 0.5], [-X, 0.5]],
	[18, [-3 * X, -1.5], [X, 0.5], [0, 1]],
	[9, [0, 0], [X, -0.5], [0, 1]]
];

/** The top, front and right faces, with the corner that they share in the middle. */
const FROM_CORNER = new Map<number, Point[]>(
	FACES_3D.flatMap(([first, start, column, row]) =>
		Array.from({ length: 9 }, (_, i): [number, Point[]] => {
			const point = (c: number, r: number): Point => [
				start[0] + c * column[0] + r * row[0],
				start[1] + c * column[1] + r * row[1]
			];
			const [c, r] = [i % 3, Math.floor(i / 3)];
			const [near, far] = [GAP, 1 - GAP];
			return [
				first + i,
				[
					point(c + near, r + near),
					point(c + far, r + near),
					point(c + far, r + far),
					point(c + near, r + far)
				]
			];
		})
	)
);

const CORNER_BODY: Point[] = [
	[0, -3],
	[3 * X, -1.5],
	[3 * X, 1.5],
	[0, 3],
	[-3 * X, 1.5],
	[-3 * X, -1.5]
];

/** The length and half the width of an arrow's head, and how far arrows stay from a sticker's middle. */
const HEAD = 0.38;
const HALF_HEAD = 0.21;
const SHORT = 0.08;

/** An arrow head with its tip at `tip`, pointing along the unit vector `way`. */
function head(tip: Point, [dx, dy]: Point): Point[] {
	const [x, y] = [tip[0] - dx * HEAD, tip[1] - dy * HEAD];
	return [tip, [x - dy * HALF_HEAD, y + dx * HALF_HEAD], [x + dy * HALF_HEAD, y - dx * HALF_HEAD]];
}

function arrow(a: Point, b: Point, swap: boolean): Arrow {
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const way: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
	const back: Point = [-way[0], -way[1]];
	const along = (p: Point, d: number): Point => [p[0] + way[0] * d, p[1] + way[1] * d];
	const [start, end] = [along(a, SHORT), along(b, -SHORT)];
	// The line stops inside the heads, or its blunt end would stick out at the tip.
	return {
		from: swap ? along(start, HEAD / 2) : start,
		to: along(end, -HEAD / 2),
		heads: swap ? [head(end, way), head(start, back)] : [head(end, way)]
	};
}

type PieceMove = [from: number, to: number];

/** The pieces that move to get from `state` to `goal`, by their stickers on top. */
function movesTo(goal: string, state: string, step: Step): PieceMove[] {
	const kinds = step === 'permute-corners' ? [CORNERS] : [CORNERS, EDGES];
	return kinds.flatMap((pieces) => {
		// Not the one of the slot.
		const top = pieces.filter((p) => p[0] < 9);
		return top.flatMap((piece): PieceMove[] => {
			const colours = coloursAt(state, piece);
			const home = top.find((p) => coloursAt(goal, p) === colours);
			return home && home !== piece ? [[piece[0], home[0]]] : [];
		});
	});
}

function longestCycle(moves: PieceMove[]): number {
	const next = new Map(moves);
	return Math.max(
		0,
		...moves.map(([from]) => {
			let length = 1;
			for (let at = next.get(from)!; at !== from; at = next.get(at)!) length++;
			return length;
		})
	);
}

const GOALS = ['', 'U', 'U2', "U'"].map((turn) => applyAlg(SOLVED, turn));

/**
 * Where the pieces go, as cubers know the case: without the turn of the whole top layer that some
 * algorithms make on the way. A G perm has two ways with six pieces: the one without a cycle of four.
 */
export function pieceMoves(state: string, step: Step): PieceMove[] {
	return GOALS.map((goal) => movesTo(goal, state, step)).reduce((best, moves) => {
		const fewer = moves.length - best.length || longestCycle(moves) - longestCycle(best);
		return fewer < 0 ? moves : best;
	});
}

function arrowsOf(state: string, step: Step): Arrow[] {
	const all = pieceMoves(state, step);
	const middle = (at: number): Point => [(at % 3) - 1, Math.floor(at / 3) - 1];
	return all.flatMap(([from, to]) => {
		const swap = all.some(([f, t]) => f === to && t === from);
		return swap && from > to ? [] : [arrow(middle(from), middle(to), swap)];
	});
}

/** Draw a state (centres home) for someone about to do `step`. */
export function draw(state: string, step: Step): Picture {
	const paint = (places: Map<number, Point[]>) =>
		[...places].map(([at, corners]) => ({ at, corners, paint: paintOf(state, step, at) }));
	if (step === 'f2l') {
		return { size: 3, body: CORNER_BODY, stickers: paint(FROM_CORNER), arrows: [] };
	}
	const permute = step === 'permute' || step === 'permute-corners';
	return {
		size: ABOVE_SIZE,
		body: ABOVE_BODY,
		stickers: paint(FROM_ABOVE),
		arrows: permute ? arrowsOf(state, step) : []
	};
}

export const pictureOf = (c: AlgCase): Picture => draw(caseState(c), stepOf(c));
