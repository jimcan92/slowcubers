import { Quaternion, Vector3 } from 'three';
import { AXES, STICKERS, TURNS, type Axis, type Move, type Vec } from '#lib/algs/cube.ts';

const same = (a: Vec, b: Vec) => a.every((v, i) => v === b[i]);

/** The 26 pieces: where each starts, and its stickers by their place in a state (see cube.ts). */
export const CUBIES = STICKERS.map((s) => s.at)
	.filter((at, i, all) => all.findIndex((other) => same(at, other)) === i)
	.map((at) => ({
		home: new Vector3(...at),
		stickers: STICKERS.flatMap((s, i) => (same(s.at, at) ? [i] : []))
	}));

const UNIT: Record<Axis, Vector3> = {
	x: new Vector3(1, 0, 0),
	y: new Vector3(0, 1, 0),
	z: new Vector3(0, 0, 1)
};
export const AXIS_VECTORS = AXES.map((axis) => UNIT[axis]);

/** What a move turns. `axis` points out of the face it is named after; a positive angle is left. */
export function turnOf({ base, quarters }: Move) {
	const [key, turns, layers] = TURNS[base];
	return {
		key,
		layers,
		axis: UNIT[key].clone().multiplyScalar(turns === 1 ? 1 : -1),
		angle: (-Math.PI / 2) * (quarters === 3 ? -1 : quarters)
	};
}

/** How every piece is turned. That also says where it is, as all turns are about the middle. */
export class Pose {
	#quats = CUBIES.map(() => new Quaternion());

	reset() {
		for (const q of this.#quats) q.identity();
	}

	/** The pieces while `move` is on its way: `amount` is 1 at its end. */
	during(move: Move, amount: number): Quaternion[] {
		const { key, layers, axis, angle } = turnOf(move);
		const turn = new Quaternion().setFromAxisAngle(axis, angle * amount);
		return this.#quats.map((q, i) => {
			const at = CUBIES[i].home.clone().applyQuaternion(q);
			return layers.includes(Math.round(at[key])) ? turn.clone().multiply(q) : q;
		});
	}

	turn(move: Move) {
		// Without this, small errors would add up over many turns.
		this.#quats = this.during(move, 1).map((q) => q.normalize());
	}

	get quats(): readonly Quaternion[] {
		return this.#quats;
	}
}
