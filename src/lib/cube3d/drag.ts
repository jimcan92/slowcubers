import { Box3, Matrix4, Quaternion, Ray, Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { Move } from '#lib/algs/cube.ts';
import { AXIS_VECTORS } from './pose.ts';

/** Where a finger touches the cube, in the cube's own axes. */
export type Grip = { point: Vector3; normal: Vector3; piece: Vector3 };
export type Size = { width: number; height: number };

/** The outside of the stickers. The cube counts as a closed box, so a touch between them is fine. */
const HALF = 1.485;
const BOX = new Box3(new Vector3(-HALF, -HALF, -HALF), new Vector3(HALF, HALF, HALF));

const matrixOf = (rotation: Quaternion) => new Matrix4().makeRotationFromQuaternion(rotation);

/** What is at a point of the picture (in px from its top left), or undefined beside the cube. */
export function gripAt(
	x: number,
	y: number,
	size: Size,
	rotation: Quaternion,
	camera: Camera
): Grip | undefined {
	const caster = new Raycaster();
	caster.setFromCamera(new Vector2((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
	const ray = new Ray().copy(caster.ray).applyMatrix4(matrixOf(rotation).invert());
	const point = ray.intersectBox(BOX, new Vector3());
	if (!point) return undefined;
	const axis = AXIS_VECTORS.reduce((a, b) =>
		Math.abs(point.dot(b)) > Math.abs(point.dot(a)) ? b : a
	);
	return {
		point,
		normal: axis.clone().multiplyScalar(Math.sign(point.dot(axis))),
		piece: point.clone().round()
	};
}

/** For each axis: the letters of its layers from -1 to 1, and which way about it they turn. */
const LAYERS: [base: string, sign: 1 | -1][][] = [
	[
		['L', 1],
		['M', 1],
		['R', -1]
	],
	[
		['D', 1],
		['E', 1],
		['U', -1]
	],
	[
		['B', 1],
		['S', -1],
		['F', -1]
	]
];

/** The turn that takes the touched sticker the way the finger went (`dx`, `dy` in px). */
export function moveOf(
	grip: Grip,
	dx: number,
	dy: number,
	size: Size,
	rotation: Quaternion,
	camera: Camera
): Move | undefined {
	const matrix = matrixOf(rotation);
	const project = (p: Vector3) => {
		const v = p.applyMatrix4(matrix).project(camera);
		return new Vector2((v.x * size.width) / 2, (-v.y * size.height) / 2);
	};
	const from = project(grip.point.clone());
	const finger = new Vector2(dx, dy).normalize();
	let best = 0;
	let move: Move | undefined;
	AXIS_VECTORS.forEach((axis, i) => {
		// Turning the touched face in its own plane would leave its middle where it is.
		if (Math.abs(axis.dot(grip.normal)) > 0.5) return;
		const step = axis.clone().cross(grip.point).multiplyScalar(0.01);
		const way = project(grip.point.clone().add(step)).sub(from).normalize();
		const along = way.dot(finger);
		if (Math.abs(along) <= Math.abs(best)) return;
		best = along;
		const [base, sign] = LAYERS[i][Math.round(grip.piece.dot(axis)) + 1];
		move = { base, quarters: Math.sign(along) === sign ? 1 : 3 };
	});
	return move;
}

/** Turn the whole cube as seen on the screen, so its surface follows the finger however it is held. */
export function orbit(rotation: Quaternion, yaw: number, tilt: number): Quaternion {
	return rotation
		.clone()
		.premultiply(new Quaternion().setFromAxisAngle(AXIS_VECTORS[1], yaw))
		.premultiply(new Quaternion().setFromAxisAngle(AXIS_VECTORS[0], tilt))
		.normalize();
}
