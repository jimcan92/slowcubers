import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { gripAt, moveOf, orbit } from './drag.ts';
import { CUBIES, turnOf } from './pose.ts';
import { fit } from './scene.ts';

const VIEWS: [string, Quaternion][] = [
	[0.5, -0.7, 0],
	[0.8, -0.6, 0],
	[0.5, 2.44, 0],
	[-0.55, 0.7, 0],
	[2.9, 0.3, 0.8]
].map((v) => [
	v.join(),
	new Quaternion().setFromEuler(new Euler(...(v as [number, number, number])))
]);

const SIZES = [
	{ width: 320, height: 220 },
	{ width: 240, height: 400 }
];

function cameraFor({ width, height }: { width: number; height: number }) {
	const camera = new PerspectiveCamera(30, 1, 1, 30);
	camera.position.z = 11.5;
	camera.updateMatrixWorld();
	fit(camera, width, height);
	return camera;
}

describe.each(SIZES)('dragging in $width x $height', (size) => {
	const camera = cameraFor(size);
	const project = (p: Vector3, rotation: Quaternion) => {
		const v = p.clone().applyQuaternion(rotation).project(camera);
		return { x: ((v.x + 1) * size.width) / 2, y: ((1 - v.y) * size.height) / 2 };
	};

	it.each(VIEWS)('held %s: every sticker goes where the finger goes', (_, rotation) => {
		let tried = 0;
		for (const { home } of CUBIES) {
			for (const axis of ['x', 'y', 'z'] as const) {
				if (!home[axis]) continue;
				const normal = new Vector3().setComponent('xyz'.indexOf(axis), home[axis]);
				const point = home.clone().addScaledVector(normal, 0.485);
				const at = project(point, rotation);
				const grip = gripAt(at.x, at.y, size, rotation, camera);
				// Another side is in front of it.
				if (!grip || grip.point.distanceTo(point) > 0.01) continue;
				expect(grip.normal.distanceTo(normal)).toBe(0);
				expect(grip.piece.distanceTo(home)).toBe(0);
				for (let way = 0; way < 16; way++) {
					const [dx, dy] = [20 * Math.cos((way * Math.PI) / 8), 20 * Math.sin((way * Math.PI) / 8)];
					const move = moveOf(grip, dx, dy, size, rotation, camera)!;
					const turn = turnOf(move);
					expect(turn.layers).toEqual([home[turn.key]]);
					expect(move.quarters).not.toBe(2);
					const after = project(
						point.clone().applyAxisAngle(turn.axis, turn.angle * 0.02),
						rotation
					);
					expect((after.x - at.x) * dx + (after.y - at.y) * dy).toBeGreaterThan(0);
					tried++;
				}
			}
		}
		// Three sides can be seen, some of them only partly in a slanted view.
		expect(tried).toBeGreaterThanOrEqual(2 * 9 * 16);
	});

	it('is beside the cube in the corners, and never cut off', () => {
		for (const [, rotation] of VIEWS) {
			expect(gripAt(2, 2, size, rotation, camera)).toBeUndefined();
			for (const x of [-1.5, 1.5]) {
				for (const y of [-1.5, 1.5]) {
					const p = project(new Vector3(x, y, 1.5), rotation);
					expect(p.x).toBeGreaterThan(0);
					expect(p.x).toBeLessThan(size.width);
					expect(p.y).toBeGreaterThan(0);
					expect(p.y).toBeLessThan(size.height);
				}
			}
		}
	});
});

describe('orbit', () => {
	it('moves the front to the right and down, however the cube is held', () => {
		for (const [, rotation] of VIEWS) {
			const front = new Vector3(0, 0, 1).applyQuaternion(rotation.clone().invert());
			const right = front.clone().applyQuaternion(orbit(rotation, 0.1, 0));
			const down = front.clone().applyQuaternion(orbit(rotation, 0, 0.1));
			expect(right.x).toBeGreaterThan(0.09);
			expect(down.y).toBeLessThan(-0.09);
		}
	});
});
