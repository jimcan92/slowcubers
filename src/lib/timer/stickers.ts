type Point = [x: number, y: number];
type Attrs = Record<string, string | undefined>;

const SHAPE = /<(rect|path)\b([^>]*?)(?:\/>|>\s*<\/\1>)/g;
const POLYGON = /^M [-\d.eE]+ [-\d.eE]+(?: L [-\d.eE]+ [-\d.eE]+){2,} Z$/;
/** Corner radius as a part of the sticker's inner circle: 15 % of the side of a cube sticker. */
const ROUND = 0.3;

const numbers = (s: string) => s.match(/-?\d[-+\d.eE]*/g)?.map(Number) ?? [];
const attrsOf = (s: string): Attrs =>
	Object.fromEntries(
		[...s.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])
	);

const box = (a: Attrs) => [a.x, a.y, a.width, a.height].map(Number);

/** The corners of a shape as they are on the drawing. */
function corners(a: Attrs, over?: Attrs): Point[] | undefined {
	let points: Point[];
	if (a.d !== undefined) {
		if (!POLYGON.test(a.d)) return;
		const n = numbers(a.d);
		points = Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
	} else {
		const [x0, y, width, h] = box(a);
		let x = x0;
		let w = width;
		// Square-1's middle layer: the next piece lies over the left part of this one.
		if (over) {
			const [left, top, covered, height] = box(over);
			if (left === x && top === y && height === h && covered < w) {
				x += covered;
				w -= covered;
			}
		}
		points = [
			[x, y],
			[x + w, y],
			[x + w, y + h],
			[x, y + h]
		];
	}
	if (a.transform !== undefined) {
		if (!a.transform.startsWith('matrix(')) return;
		const [m0, m1, m2, m3, m4, m5] = numbers(a.transform);
		points = points.map(([x, y]) => [m0 * x + m2 * y + m4, m1 * x + m3 * y + m5]);
	}
	return points;
}

/**
 * The path of a sticker inside the black lines: its sides moved in by half a line and the radius,
 * and a round stroke that takes the radius back. Nothing for a shape too thin for that.
 */
function sticker(points: Point[], color: string, line: number): string | undefined {
	const sides = points.map(([x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		const length = Math.hypot(nx - x, ny - y);
		return { x, y, dx: (nx - x) / length, dy: (ny - y) / length, length };
	});
	const area = sides.reduce((sum, s) => sum + (s.x * s.dy - s.y * s.dx) * s.length, 0) / 2;
	const around = sides.reduce((sum, s) => sum + s.length, 0);
	// The same radius takes more off a sharp corner, so a shape with one gets a smaller radius.
	const sharp = Math.min(
		0,
		...sides.map((s, i) => sides.at(i - 1)!.dx * s.dx + sides.at(i - 1)!.dy * s.dy)
	);
	const radius = ((ROUND * 2 * Math.abs(area)) / around) * Math.sqrt(1 + sharp);
	const inset = (line / 2 + radius) * Math.sign(area);
	const inner = sides.map((s, i): Point => {
		const before = sides.at(i - 1)!;
		// How far along both sides the corner moves in.
		const t = inset / (before.dx * s.dy - before.dy * s.dx);
		return [s.x + (s.dx - before.dx) * t, s.y + (s.dy - before.dy) * t];
	});
	// A side that turned around: the shape is gone. Also false for a number that is not finite.
	const whole = sides.every((s, i) => {
		const [x, y] = inner[i];
		const [nx, ny] = inner[(i + 1) % inner.length];
		return (nx - x) * s.dx + (ny - y) * s.dy > 0;
	});
	if (!whole) return;
	const d = inner.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L');
	return `<path d="M${d}Z" fill="${color}" stroke="${color}" stroke-width="${+(2 * radius).toFixed(2)}" stroke-linejoin="round"/>`;
}

/**
 * TNoodle's drawing with slightly rounded stickers: every piece turns black, and its sticker lies
 * on it, inside the lines. Whatever is not a sticker stays as it is.
 */
export function roundStickers(svg: string): string {
	// Clock has dials, not stickers.
	if (svg.includes('<ellipse')) return svg;
	const line = Number(/^<svg[^>]*stroke-width:([\d.]+)px/.exec(svg)?.[1] ?? 1);
	const shapes = [...svg.matchAll(SHAPE)].map((m) => attrsOf(m[2]));
	let i = 0;
	return svg.replace(SHAPE, (tag, name: string, text: string) => {
		const shape = shapes[i++];
		const next = shapes[i];
		if (!shape.fill?.startsWith('#')) return tag;
		const over = !shape.stroke && next?.fill !== 'none' && !next?.stroke ? next : undefined;
		const points = corners(shape, over);
		const top = points && sticker(points, shape.fill, line);
		if (!top) return tag;
		// No fill is black.
		return `<${name}${text.replace(/\s*\bfill="[^"]*"/, '')}/>${top}`;
	});
}
