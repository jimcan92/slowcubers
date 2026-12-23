/** Where a finger is, and when (ms). */
export type Point = { x: number; y: number; t: number };
/** The tab to go to: the next one (swipe left), the previous one, or none. */
export type Step = -1 | 0 | 1;

/** The system's own back swipe starts this close to the side of the screen. */
const EDGE = 24;
/** Movement that tells a swipe from a scroll or a finger that is not quite still. */
const CLAIM = 24;
const DISTANCE = 60;
/** A shorter swipe counts when it is this fast, in px/ms. */
const FLICK = 0.3;

const sideways = (from: Point, to: Point) => Math.abs(to.x - from.x) >= 2 * Math.abs(to.y - from.y);

/** Follows one finger. Pure: no DOM. */
export class Swipe {
	/** The finger clearly moves sideways: the touch is a swipe, not a tap, hold or scroll. */
	claimed = false;
	private from?: Point;

	start(p: Point, width: number) {
		this.claimed = false;
		this.from = p.x < EDGE || p.x > width - EDGE ? undefined : p;
	}

	/** True once, when the touch turns out to be a swipe. */
	move(p: Point): boolean {
		if (!this.from || this.claimed) return false;
		if (Math.max(Math.abs(p.x - this.from.x), Math.abs(p.y - this.from.y)) < CLAIM) return false;
		if (sideways(this.from, p)) this.claimed = true;
		else this.drop();
		return this.claimed;
	}

	end(p: Point): Step {
		const { from, claimed } = this;
		this.drop();
		if (!from || !claimed || !sideways(from, p)) return 0;
		const dx = p.x - from.x;
		const far = Math.abs(dx);
		const flick = far >= CLAIM && far >= FLICK * (p.t - from.t);
		if (far < DISTANCE && !flick) return 0;
		return dx < 0 ? 1 : -1;
	}

	/** Not a swipe after all; ignore the finger until the next touch. */
	drop() {
		this.from = undefined;
		this.claimed = false;
	}
}

/** Fields need the finger themselves, and the trend chart shows the solve under it. */
const KEEPS_TOUCH = 'input, select, textarea, [contenteditable], [data-testid="trend"]';

/** The touched element has its own use for sideways movement. */
export function keepsTouch(target: Element): boolean {
	if (target.closest(KEEPS_TOUCH)) return true;
	for (let el: Element | null = target; el; el = el.parentElement) {
		// More than a rounding difference.
		if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) {
			return true;
		}
	}
	return false;
}
