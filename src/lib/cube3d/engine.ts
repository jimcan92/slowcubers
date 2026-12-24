import { Euler, Quaternion } from 'three';
import { on } from 'svelte/events';
import type { Move } from '#lib/algs/cube.ts';
import type { Paint } from '#lib/algs/picture.ts';
import { gripAt, moveOf, orbit, type Grip } from './drag.ts';
import { Player, type PlayOptions, type Status } from './player.ts';
import { createView, type CubeView } from './scene.ts';

/** How the cube is held at first: from above for the last layer, or as in Cube Lab. */
export type Look = 'top' | 'front';
const LOOKS: Record<Look, Quaternion> = {
	top: new Quaternion().setFromEuler(new Euler(0.8, -0.6, 0)),
	front: new Quaternion().setFromEuler(new Euler(0.5, -0.7, 0))
};

/** `turned`: it is not held as `look` put it. */
export type CubeStatus = Status & { turned: boolean };

export type CubeEvents = {
	onchange?: (status: CubeStatus) => void;
	/** A layer was turned by dragging it. */
	onturn?: (move: Move) => void;
	/** The browser took the drawing context away, or gave it back. */
	onlost?: (lost: boolean) => void;
};

/** A finger that moves less than this (px) does not turn a layer yet. */
const DRAG = 12;
/** Radians per px, and per press of an arrow key. */
const ORBIT = 0.009;
const KEY = 0.15;
const ARROWS: Record<string, [yaw: number, tilt: number]> = {
	ArrowLeft: [-KEY, 0],
	ArrowRight: [KEY, 0],
	ArrowUp: [0, -KEY],
	ArrowDown: [0, KEY]
};
/** After a hitch the turn goes on from where it was, so no move is skipped. */
const LONGEST_FRAME = 100;

/** A cube on the page: draws it, plays moves and follows the finger. Idle, it does nothing at all. */
export class CubeEngine {
	#player = new Player();
	#rotation = LOOKS.front;
	#look: Look = 'front';
	#status: CubeStatus = { ...this.#player.status, turned: false };
	#frame = 0;
	/** When the last frame was, while time runs. */
	#last?: number;
	#drag?: { id: number; x: number; y: number; grip?: Grip; done: boolean };
	#lost = false;
	#cleanup: (() => void)[] = [];
	#motion = matchMedia('(prefers-reduced-motion: reduce)');

	constructor(
		/** Takes the drags and the arrow keys. The canvas fills it. */
		private host: HTMLElement,
		canvas: HTMLCanvasElement,
		private view: CubeView,
		private events: CubeEvents = {}
	) {
		const sizes = new ResizeObserver(() => this.#resize());
		sizes.observe(host);
		this.#cleanup.push(
			() => sizes.disconnect(),
			on(host, 'pointerdown', (e) => this.#press(e)),
			on(host, 'pointermove', (e) => this.#move(e)),
			on(host, 'pointerup', (e) => this.#release(e)),
			on(host, 'pointercancel', (e) => this.#release(e)),
			on(host, 'lostpointercapture', (e) => this.#release(e)),
			on(host, 'keydown', (e) => this.#key(e)),
			on(document, 'visibilitychange', () => document.hidden && this.#hide()),
			on(canvas, 'webglcontextlost', (e) => this.#lose(e)),
			on(canvas, 'webglcontextrestored', () => this.#restore())
		);
		this.#resize();
		this.#update();
	}

	get status(): CubeStatus {
		return this.#status;
	}

	/** Put the cube in this position. Its stickers keep `paints` (or their colours) as they move. */
	show(state: string, paints: Paint[] = [...state] as Paint[]) {
		this.#player.show(state);
		this.view.paint(paints);
		this.#update();
	}

	/** Hold the cube like this. */
	look(look: Look) {
		this.#look = look;
		this.#rotation = LOOKS[look];
		this.#update();
	}

	play(moves: Move[], options?: PlayOptions) {
		this.#player.play(moves, options);
		this.#update();
	}

	pause() {
		this.#player.pause();
		this.#update();
	}

	resume() {
		this.#player.resume();
		this.#update();
	}

	/** One turn by hand. */
	turn(move: Move) {
		this.#player.turn(move);
		this.#update();
	}

	/** Stop, and finish a turn that has begun. */
	settle() {
		this.#player.settle();
		this.#update();
	}

	dispose() {
		cancelAnimationFrame(this.#frame);
		for (const stop of this.#cleanup) stop();
		this.view.dispose();
	}

	#update() {
		this.#tell();
		this.#request();
	}

	#request() {
		if (!this.#lost) this.#frame ||= requestAnimationFrame((now) => this.#tick(now));
	}

	#tell() {
		const last = this.#status;
		const next = { ...this.#player.status, turned: this.#rotation !== LOOKS[this.#look] };
		if (Object.entries(next).every(([key, value]) => last[key as keyof CubeStatus] === value))
			return;
		this.#status = next;
		this.events.onchange?.(next);
	}

	#tick(now: number) {
		this.#frame = 0;
		this.#player.advance(Math.min(now - (this.#last ?? now), LONGEST_FRAME));
		this.#draw();
		this.#tell();
		this.#last = this.#player.running ? now : undefined;
		if (this.#player.running) this.#request();
	}

	#draw() {
		if (!this.#lost) this.view.draw(this.#player, this.#rotation, this.#motion.matches);
	}

	#resize() {
		const { clientWidth: width, clientHeight: height } = this.host;
		if (!width || !height) return;
		this.view.resize(width, height);
		// Not with the next frame: the canvas is empty after this.
		this.#draw();
	}

	/** Nobody sees it. A scramble must be whole, but an algorithm can wait. */
	#hide() {
		if (this.#player.status.phase === 'playing' && !this.#player.whole) this.#player.pause();
		else if (this.#player.running) this.#player.settle();
		this.#update();
	}

	#lose(e: Event) {
		// Without this the browser never gives it back.
		e.preventDefault();
		this.#hide();
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#lost = true;
		this.events.onlost?.(true);
	}

	#restore() {
		this.#lost = false;
		this.events.onlost?.(false);
		this.#resize();
		this.#update();
	}

	#press(e: PointerEvent) {
		if (this.#drag || e.button || this.#lost) return;
		const { x, y, size } = this.#place(e);
		const grip = gripAt(x, y, size, this.#rotation, this.view.camera);
		this.#drag = { id: e.pointerId, x, y, grip, done: false };
		this.host.setPointerCapture(e.pointerId);
	}

	#move(e: PointerEvent) {
		const drag = this.#drag;
		if (drag?.id !== e.pointerId || drag.done) return;
		const { x, y, size } = this.#place(e);
		const dx = x - drag.x;
		const dy = y - drag.y;
		if (!drag.grip) {
			drag.x = x;
			drag.y = y;
			this.#orbit(dx * ORBIT, dy * ORBIT);
			return;
		}
		if (Math.hypot(dx, dy) < DRAG) return;
		drag.done = true;
		const move = moveOf(drag.grip, dx, dy, size, this.#rotation, this.view.camera);
		if (!move) return;
		this.turn(move);
		this.events.onturn?.(move);
	}

	#release(e: PointerEvent) {
		if (this.#drag?.id === e.pointerId) this.#drag = undefined;
	}

	#key(e: KeyboardEvent) {
		const way = ARROWS[e.key];
		if (!way || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		this.#orbit(...way);
	}

	#orbit(yaw: number, tilt: number) {
		this.#rotation = orbit(this.#rotation, yaw, tilt);
		this.#update();
	}

	#place(e: PointerEvent) {
		const { left, top, width, height } = this.host.getBoundingClientRect();
		return { x: e.clientX - left, y: e.clientY - top, size: { width, height } };
	}
}

export type CubeOptions = CubeEvents & {
	host: HTMLElement;
	canvas: HTMLCanvasElement;
	context: WebGL2RenderingContext;
};

/** Throws when the browser cannot draw it after all. */
export function createCube({ host, canvas, context, ...events }: CubeOptions): CubeEngine {
	return new CubeEngine(host, canvas, createView(canvas, context), events);
}
