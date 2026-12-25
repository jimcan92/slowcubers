import { describe, expect, it } from 'vitest';
import { drawScramble, scramble } from '@jimcan92/tnoodle-rs';
import { EVENTS } from './events.ts';
import { roundStickers } from './stickers.ts';

const KEYS = [...new Set(EVENTS.map((e) => e.tnoodle))].filter((key) => key !== 'clock');
const COUNT: Record<string, number> = {
	'222': 24,
	'333': 54,
	'444': 96,
	'555': 150,
	'666': 216,
	'777': 294,
	pyram: 36,
	skewb: 30,
	minx: 132,
	sq1: 42
};

const fills = (svg: string) => [...svg.matchAll(/ fill="(#\w+)"/g)].map((m) => m[1]);
const round = (svg: string) => [...svg.matchAll(/<path [^>]*stroke-linejoin="round"\/>/g)];
const draw = (key: string) => drawScramble(key, scramble(key));

describe('roundStickers', () => {
	it.each(KEYS)(
		'%s keeps its stickers, their colours and their order',
		{ timeout: 30_000 },
		(key) => {
			const before = draw(key);
			const after = roundStickers(before);
			expect(fills(after)).toEqual(fills(before));
			const stickers = round(after);
			expect(stickers).toHaveLength(COUNT[key.slice(0, 3)] ?? COUNT[key]);
			expect(after).not.toMatch(/NaN|Infinity/);
			const paths = stickers.map(([tag]) => / d="M([^"]+)Z"/.exec(tag)![1]);
			for (const n of paths.join(' ').split(/[ L]/)) expect(Number.isFinite(Number(n))).toBe(true);
			expect(after.split('>')[0]).toBe(before.split('>')[0]);
		}
	);

	it('leaves a clock as it is', () => {
		const svg = draw('clock');
		expect(roundStickers(svg)).toBe(svg);
	});

	it('moves a sticker inside the black lines and gives it round corners', () => {
		expect(
			roundStickers(
				'<svg><rect x="2.0" width="10.0" y="4.0" fill="#ffff00" stroke="#000000" height="10.0">\n</rect></svg>'
			)
		).toBe(
			'<svg><rect x="2.0" width="10.0" y="4.0" stroke="#000000" height="10.0"/>' +
				'<path d="M4 6L10 6L10 12L4 12Z" fill="#ffff00" stroke="#ffff00" stroke-width="3" stroke-linejoin="round"/></svg>'
		);
	});

	it("shows both pieces of Square-1's middle layer beside each other", () => {
		const middle = round(roundStickers(drawScramble('sq1', ''))).slice(0, 2);
		const [right, left] = middle.map(([tag]) => {
			const xs = [.../ d="M([^"]+)Z"/.exec(tag)![1].matchAll(/(?:^|L)(\S+)/g)].map((m) => +m[1]);
			return [Math.min(...xs), Math.max(...xs)];
		});
		expect(left[1]).toBeLessThan(right[0]);
	});

	it.each([
		'<svg><circle r="5" fill="#fff"/></svg>',
		'<svg><rect width="5" height="5" fill="#fff"/></svg>',
		'<svg><rect x="0" y="0" width="5" height="5" fill="none" stroke="#000000"/></svg>',
		'<svg><rect x="0" y="0" width="50" height="1" fill="#ffffff" stroke="#000000"/></svg>',
		'<svg><path d="M 0 0 C 1 1 2 2 3 3 Z" fill="#ffffff"/></svg>',
		'<svg><path d="M 0 0 L 9 0 L 9 9 Z" fill="#ffffff" transform="rotate(45)"/></svg>',
		'not a drawing'
	])('returns what it does not know unchanged: %s', (svg) => {
		expect(roundStickers(svg)).toBe(svg);
	});
});
