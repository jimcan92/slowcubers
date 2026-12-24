import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
	applyAlg,
	formatAlg,
	isSolved,
	parseAlg,
	SOLVED,
	stateBefore,
	STICKERS
} from '#lib/algs/cube.ts';
import { paintsOf } from '#lib/algs/picture.ts';
import { stepOf } from '#lib/algs/recognise.ts';
import { ALG_SETS } from '#lib/algs/sets.ts';
import { Player, turnTime } from './player.ts';
import { CUBIES, Pose } from './pose.ts';

const placeKey = (at: Vector3, normal: Vector3) =>
	[...at.toArray(), ...normal.toArray()].map((v) => Math.round(v) + 0).join();
const PLACES = new Map(
	STICKERS.map((s, i) => [placeKey(new Vector3(...s.at), new Vector3(...s.normal)), i])
);

/** What someone sees who looks at the pieces: the colours of `start`, where they are now. */
function seen(pose: Pose, start: string): string {
	const state: string[] = [];
	CUBIES.forEach(({ home, stickers }, i) => {
		const q = pose.quats[i];
		for (const s of stickers) {
			const normal = new Vector3(...STICKERS[s].normal).applyQuaternion(q);
			state[PLACES.get(placeKey(home.clone().applyQuaternion(q), normal))!] = start[s];
		}
	});
	return state.join('');
}

const algs = ALG_SETS.flatMap((set) =>
	set.cases.flatMap((c) => c.algs.map((alg) => [`${c.id}: ${alg}`, alg, c] as const))
);

describe('every algorithm on the cube', () => {
	it.each(algs)('%s', (_, alg) => {
		const start = stateBefore(alg);
		const player = new Player();
		player.show(start);
		expect(seen(player.pose, start)).toBe(start);
		player.play(parseAlg(alg));
		let state = start;
		for (const [i, move] of parseAlg(alg).entries()) {
			expect(player.status).toMatchObject({ phase: 'playing', step: i, state });
			player.advance(turnTime(move));
			state = applyAlg(state, formatAlg([move]));
			expect(seen(player.pose, start)).toBe(state);
			expect(player.status.state).toBe(state);
		}
		expect(player.status).toMatchObject({ phase: 'ended', turning: false });
		expect(player.status.step).toBeUndefined();
		expect(isSolved(state)).toBe(true);
	});

	it('has grey stickers only where the pictures have them', () => {
		const paints = algs.map(([, alg, c]) => paintsOf(stateBefore(alg), stepOf(c)));
		for (const [i, [, , c]] of algs.entries()) {
			const grey = paints[i].filter((p) => p === 'other' || p === 'any').length;
			if (c.set === 'pll') expect(grey).toBe(0);
			// All of the top layer but its yellow stickers.
			if (c.set === 'oll') expect(grey).toBe(12);
			// The four corners and edges with yellow, wherever they are.
			if (c.set === 'f2l') expect(grey).toBe(4 * 3 + 4 * 2);
		}
	});
});

describe('Pose', () => {
	it('knows every move of the notation, and stays exact over many', () => {
		const pose = new Pose();
		let state = SOLVED;
		for (let i = 0; i < 40; i++) {
			for (const move of parseAlg("R L' U2 D F' B M E' S2 r l' u2 d f' b x y' z2 Rw")) {
				pose.turn(move);
				state = applyAlg(state, formatAlg([move]));
			}
			expect(seen(pose, SOLVED)).toBe(state);
		}
		for (const q of pose.quats) expect(q.length()).toBeCloseTo(1, 12);
	});

	it('moves only the layer, the short way round', () => {
		const pose = new Pose();
		const [move] = parseAlg("R'");
		const half = pose.during(move, 0.5);
		half.forEach((q, i) => {
			const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
			expect(angle).toBeCloseTo(CUBIES[i].home.x === 1 ? Math.PI / 4 : 0);
		});
		// The top of the right side comes to the front.
		const top = CUBIES.findIndex((c) => c.home.equals(new Vector3(1, 1, 0)));
		expect(CUBIES[top].home.clone().applyQuaternion(half[top]).z).toBeGreaterThan(0.5);
	});
});

describe('Player', () => {
	function playing(alg: string, options = {}) {
		const player = new Player();
		player.play(parseAlg(alg), options);
		return player;
	}

	it('takes longer for a half turn, and less in a scramble', () => {
		const [quarter, half] = parseAlg('U U2');
		expect([turnTime(quarter), turnTime(half), turnTime(half, true)]).toEqual([700, 950, 180]);
	});

	it('goes on in the middle of a turn after a pause', () => {
		const player = playing('R U');
		player.advance(350);
		player.pause();
		player.advance(5000);
		expect(player.running).toBe(false);
		expect(player.status).toMatchObject({ phase: 'paused', step: 0, state: SOLVED });
		expect(player.turning?.progress).toBe(0.5);
		player.resume();
		player.advance(350);
		expect(player.status).toMatchObject({
			phase: 'playing',
			step: 1,
			state: applyAlg(SOLVED, 'R')
		});
	});

	it('is stopped by a turn, which finishes the one on its way first', () => {
		const player = playing('R U F');
		player.advance(800);
		player.turn(parseAlg('L')[0]);
		expect(player.status).toMatchObject({ phase: 'idle', turning: true });
		expect(player.status.step).toBeUndefined();
		expect(player.status.state).toBe(applyAlg(SOLVED, 'R U'));
		player.advance(700);
		expect(player.status.state).toBe(applyAlg(SOLVED, 'R U L'));
		expect(player.running).toBe(false);
	});

	it('does not do a move that has not begun', () => {
		const player = playing('R U');
		player.advance(700);
		player.settle();
		expect(player.status.state).toBe(applyAlg(SOLVED, 'R'));
	});

	it('loses no turn by hand, however quick they come', () => {
		const player = new Player();
		for (const move of parseAlg("R U R' U'")) player.turn(move);
		player.settle();
		expect(player.status).toMatchObject({ state: applyAlg(SOLVED, "R U R' U'"), changed: true });
	});

	it('ends a scramble when something interrupts it', () => {
		const player = playing("R U F2 D'", { fast: true, whole: true });
		player.advance(200);
		player.turn(parseAlg('L')[0]);
		player.settle();
		expect(player.status.state).toBe(applyAlg(SOLVED, "R U F2 D' L"));
	});

	it('is unchanged again when the turns are taken back', () => {
		const player = new Player();
		player.show(stateBefore('R U'));
		expect(player.status.changed).toBe(false);
		for (const move of parseAlg("R R'")) {
			player.turn(move);
			expect(player.status.changed).toBe(true);
			player.advance(700);
		}
		expect(player.status.changed).toBe(false);
	});

	it('has nothing to do for an empty algorithm', () => {
		expect(playing('').status.phase).toBe('ended');
	});
});
