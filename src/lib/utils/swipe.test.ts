// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navItems, tabIndex } from '#lib/components/nav.ts';
import { keepsTouch, Swipe } from './swipe.ts';

const WIDTH = 400;

/** A finger from the first point through the others, 100 ms apart unless given. */
function drag(points: [x: number, y: number][], ms = 100) {
	const swipe = new Swipe();
	const [first, ...rest] = points.map(([x, y], i) => ({ x, y, t: 1000 + i * ms }));
	swipe.start(first, WIDTH);
	const claims = rest.filter((p) => swipe.move(p)).length;
	return { claims, step: swipe.end(rest.at(-1) ?? first) };
}

describe('Swipe', () => {
	it.each([
		['left: next', 200, 120, 1],
		['right: previous', 200, 280, -1]
	])('%s', (_, from, to, step) => {
		expect(
			drag([
				[from, 300],
				[(from + to) / 2, 305],
				[to, 310]
			])
		).toEqual({ claims: 1, step });
	});

	it('needs 60px, or less when quick', () => {
		expect(
			drag(
				[
					[200, 300],
					[150, 300]
				],
				400
			).step
		).toBe(0);
		expect(
			drag(
				[
					[200, 300],
					[140, 300]
				],
				400
			).step
		).toBe(1);
		expect(
			drag(
				[
					[200, 300],
					[165, 300]
				],
				80
			).step
		).toBe(1);
	});

	it('leaves taps, jitter and scrolling alone', () => {
		expect(drag([[200, 300]])).toEqual({ claims: 0, step: 0 });
		expect(
			drag(
				[
					[200, 300],
					[180, 305],
					[221, 298]
				],
				10
			)
		).toEqual({ claims: 0, step: 0 });
		expect(
			drag([
				[200, 300],
				[205, 200]
			])
		).toEqual({ claims: 0, step: 0 });
		expect(
			drag([
				[200, 300],
				[150, 260]
			])
		).toEqual({ claims: 0, step: 0 });
	});

	it('a scroll that turns sideways later stays a scroll', () => {
		expect(
			drag([
				[200, 300],
				[200, 270],
				[50, 270]
			])
		).toEqual({ claims: 0, step: 0 });
	});

	it('moving back before the release changes nothing', () => {
		expect(
			drag([
				[200, 300],
				[120, 300],
				[195, 300]
			])
		).toEqual({ claims: 1, step: 0 });
	});

	it('ignores touches from the sides of the screen', () => {
		expect(
			drag([
				[10, 300],
				[200, 300]
			]).step
		).toBe(0);
		expect(
			drag([
				[390, 300],
				[200, 300]
			]).step
		).toBe(0);
	});

	it('stays dropped until the next touch', () => {
		const swipe = new Swipe();
		swipe.start({ x: 200, y: 300, t: 0 }, WIDTH);
		swipe.drop();
		expect(swipe.move({ x: 100, y: 300, t: 50 })).toBe(false);
		expect(swipe.end({ x: 100, y: 300, t: 60 })).toBe(0);
		swipe.start({ x: 200, y: 300, t: 100 }, WIDTH);
		expect(swipe.move({ x: 100, y: 300, t: 150 })).toBe(true);
	});
});

describe('keepsTouch', () => {
	afterEach(() => document.body.replaceChildren());

	function inner(html: string) {
		document.body.innerHTML = html;
		return document.querySelector('[data-t]')!;
	}

	it('for fields and the trend chart, not for buttons', () => {
		expect(keepsTouch(inner('<input data-t />'))).toBe(true);
		expect(keepsTouch(inner('<figure data-testid="trend"><svg data-t></svg></figure>'))).toBe(true);
		expect(keepsTouch(inner('<button><span data-t>x</span></button>'))).toBe(false);
	});

	it('for a sideways scroller only when there is something to scroll', () => {
		const el = inner('<div style="overflow-x: auto"><p data-t>x</p></div>');
		const width = vi.spyOn(el.parentElement!, 'scrollWidth', 'get').mockReturnValue(0);
		expect(keepsTouch(el)).toBe(false);
		width.mockReturnValue(900);
		expect(keepsTouch(el)).toBe(true);
	});
});

describe('tabIndex', () => {
	it.each([
		['/', false, 0],
		['/', true, 1],
		['/stats', false, 2],
		['/algs', false, 3],
		['/leaderboards/official', false, 4],
		['/leaderboards/records', false, -1],
		['/me/settings', false, 5],
		['/me/wca', false, -1],
		['/login', false, -1],
		['/practice', false, -1],
		['/privacy', false, -1]
	])('%s, panel %s: %i', (pathname, panel, index) => {
		expect(tabIndex(navItems({ loggedIn: true }), pathname, panel)).toBe(index);
	});

	it('Me is the login page when logged out', () => {
		expect(tabIndex(navItems({ canLogin: true }), '/login', false)).toBe(5);
		expect(tabIndex(navItems(), '/login', false)).toBe(-1);
	});
});
