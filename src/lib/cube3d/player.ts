import { applyAlg, formatAlg, SOLVED, type Move } from '#lib/algs/cube.ts';
import { Pose } from './pose.ts';

export type PlayOptions = {
	/** Quick turns, for a scramble. */
	fast?: boolean;
	/** Whatever stops it, the cube ends as after the last move. */
	whole?: boolean;
};

export type Status = {
	/** The stickers after the last finished turn (see cube.ts). */
	state: string;
	phase: 'idle' | 'playing' | 'paused' | 'ended';
	/** The move that is turning, counted from 0. Only while playing or paused, not by hand. */
	step?: number;
	/** A turn is on its way or waits in the middle of one, by hand too. */
	turning: boolean;
	/** The cube is not as `show` put it. */
	changed: boolean;
};

/** How long a turn takes, in ms. */
export const turnTime = (move: Move, fast = false) =>
	fast ? 180 : move.quarters === 2 ? 950 : 700;

/** The cube over time: what it shows, and the moves it still has to do. No DOM and no clock. */
export class Player {
	readonly pose = new Pose();
	#start = SOLVED;
	#state = SOLVED;
	#phase: Status['phase'] = 'idle';
	/** The algorithm that plays, or the one turn by hand (then the phase is idle). */
	#moves: Move[] = [];
	#at = 0;
	#time = 0;
	#options: PlayOptions = {};

	/** Put the cube in this position. */
	show(state: string) {
		this.#drop();
		this.pose.reset();
		this.#start = this.#state = state;
	}

	play(moves: Move[], options: PlayOptions = {}) {
		this.settle();
		this.#moves = moves;
		this.#options = options;
		this.#phase = moves.length ? 'playing' : 'ended';
	}

	pause() {
		if (this.#phase === 'playing') this.#phase = 'paused';
	}

	resume() {
		if (this.#phase === 'paused') this.#phase = 'playing';
	}

	/** One turn by hand. It ends whatever plays. */
	turn(move: Move) {
		this.settle();
		this.#moves = [move];
	}

	/** Stop. A turn that has begun is finished at once, so the cube is never left askew. */
	settle() {
		if (this.#options.whole) while (this.#current) this.#finish();
		else if (this.#current && (this.#time > 0 || this.#phase === 'idle')) this.#finish();
		this.#drop();
	}

	/** Let `ms` pass. */
	advance(ms: number) {
		if (!this.running) return;
		this.#time += ms;
		while (this.#current && this.#time >= this.#duration) {
			const rest = this.#time - this.#duration;
			this.#finish();
			this.#time = this.#current ? rest : 0;
		}
	}

	/** Time matters now. */
	get running(): boolean {
		return !!this.#current && this.#phase !== 'paused';
	}

	/** A scramble that has to be finished. */
	get whole(): boolean {
		return !!this.#current && !!this.#options.whole;
	}

	/** The turn on its way, and which part of its time has passed. */
	get turning(): { move: Move; progress: number; ms: number } | undefined {
		if (!this.#current) return undefined;
		const ms = this.#duration;
		return { move: this.#current, progress: this.#time / ms, ms };
	}

	get status(): Status {
		const playing = this.#phase === 'playing' || this.#phase === 'paused';
		return {
			state: this.#state,
			phase: this.#phase,
			step: playing ? this.#at : undefined,
			turning: !!this.#current,
			changed: !!this.#current || this.#state !== this.#start
		};
	}

	get #current(): Move | undefined {
		return this.#moves[this.#at];
	}

	get #duration(): number {
		return turnTime(this.#current!, this.#options.fast);
	}

	#finish() {
		const move = this.#current!;
		this.pose.turn(move);
		this.#state = applyAlg(this.#state, formatAlg([move]));
		this.#at++;
		this.#time = 0;
		if (!this.#current && this.#phase !== 'idle') this.#phase = 'ended';
	}

	#drop() {
		this.#moves = [];
		this.#at = 0;
		this.#time = 0;
		this.#options = {};
		this.#phase = 'idle';
	}
}
