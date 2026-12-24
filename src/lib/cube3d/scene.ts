import {
	ConeGeometry,
	DirectionalLight,
	Group,
	HemisphereLight,
	Mesh,
	MeshBasicMaterial,
	MeshLambertMaterial,
	MeshStandardMaterial,
	NoToneMapping,
	PerspectiveCamera,
	Quaternion,
	Scene,
	Shape,
	ShapeGeometry,
	SRGBColorSpace,
	TorusGeometry,
	Vector3,
	WebGLRenderer,
	type BufferGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STICKERS } from '#lib/algs/cube.ts';
import type { Paint } from '#lib/algs/picture.ts';
import { CUBIES, turnOf } from './pose.ts';
import type { Player } from './player.ts';

// Cube Lab with yellow on top. The greys are those of the pictures (CaseImage.svelte).
const COLOURS: Record<Paint, string> = {
	U: '#ffd400',
	R: '#ff7a00',
	F: '#00a651',
	D: '#ffffff',
	L: '#d7262b',
	B: '#1f5fe0',
	other: '#71717a',
	any: '#34343a'
};
const BODY = '#0c0d10';
const ACCENT = '#ffd400';
const EDGE = '#101217';

const FOV = 30;
const DISTANCE = 11.5;
const Z = new Vector3(0, 0, 1);
const facing = (way: Vector3) => new Quaternion().setFromUnitVectors(Z, way);

function stickerShape(): Shape {
	const h = 0.42;
	const r = 0.1;
	const s = new Shape();
	s.moveTo(-h + r, -h);
	s.lineTo(h - r, -h);
	s.quadraticCurveTo(h, -h, h, -h + r);
	s.lineTo(h, h - r);
	s.quadraticCurveTo(h, h, h - r, h);
	s.lineTo(-h + r, h);
	s.quadraticCurveTo(-h, h, -h, h - r);
	s.lineTo(-h, -h + r);
	s.quadraticCurveTo(-h, -h, -h + r, -h);
	return s;
}

/** Moves slowly at both ends, with a very small overshoot. */
export function turnEase(t: number): number {
	if (t >= 0.8) return 1 + 0.01 * Math.sin((Math.PI * (t - 0.8)) / 0.2) ** 2;
	const x = t / 0.8;
	return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
}

/** What the engine needs to show a cube. Tests have one without WebGL. */
export interface CubeView {
	camera: PerspectiveCamera;
	/** The colour of every sticker of the start position. They keep it as they move. */
	paint(paints: Paint[]): void;
	/** `still`: no movement, a turn shows as done from its start. */
	draw(player: Player, rotation: Quaternion, still: boolean): void;
	resize(width: number, height: number): void;
	dispose(): void;
}

/** How much of a circle the arrow is. */
const ARC = Math.PI * 1.3;

/** The arrow that shows which layer turns, and which way. */
class TurnArrow {
	readonly group = new Group();
	#spin = new Group();
	#face = new Group();
	#ring = new Group();
	#materials: MeshBasicMaterial[] = [];

	constructor(geometry: <T extends BufferGeometry>(g: T) => T) {
		// The dark one is a little thicker and lies below, as yellow alone would be lost on yellow.
		for (const [colour, extra, order] of [
			[EDGE, 0.022, 1],
			[ACCENT, 0, 2]
		] as const) {
			const material = new MeshBasicMaterial({
				color: colour,
				transparent: true,
				depthWrite: false
			});
			this.#materials.push(material);
			const cone = geometry(new ConeGeometry(0.085 + extra * 1.6, 0.22 + extra * 4, 12));
			for (const [part, radius, segments] of [
				[this.#face, 0.92, 36],
				[this.#ring, 2.3, 72]
			] as const) {
				const line = new Mesh(
					geometry(new TorusGeometry(radius, 0.027 + extra, 6, segments, ARC)),
					material
				);
				const head = new Mesh(cone, material);
				// At the end of the arc, pointing on along the circle.
				head.position.set(radius * Math.cos(ARC), radius * Math.sin(ARC), 0);
				head.rotation.z = ARC;
				line.renderOrder = head.renderOrder = order;
				part.add(line, head);
			}
		}
		this.#spin.add(this.#face, this.#ring);
		this.group.add(this.#spin);
	}

	draw(turning: Player['turning'], still: boolean) {
		// In a quick scramble it would only flicker.
		this.group.visible = !!turning && turning.ms > 300;
		if (!turning || !this.group.visible) return;
		const { move, progress, ms } = turning;
		const { axis, angle, layers } = turnOf(move);
		const whole = layers.length === 3;
		// A slice has its arrow round the cube, as it has no face of its own.
		const slice = layers.length === 1 && layers[0] === 0;
		this.#ring.visible = whole || slice;
		this.#face.visible = !this.#ring.visible;
		this.group.position.copy(axis).multiplyScalar(whole ? 1.6 : slice ? 0 : 1.53);
		this.group.quaternion.copy(facing(axis));
		this.#spin.rotation.z = angle * (still ? 1 : turnEase(progress));
		// Clockwise is the same arrow seen from behind.
		const flip = angle < 0 ? Math.PI : 0;
		this.#face.rotation.x = this.#ring.rotation.x = flip;
		const fade = still ? 1 : Math.min(1, (progress * ms) / 150, ((1 - progress) * ms) / 150);
		for (const m of this.#materials) m.opacity = 0.85 * fade;
	}

	dispose() {
		for (const m of this.#materials) m.dispose();
	}
}

/** The cube of Cube Lab, drawn with a context that the caller got from `canvas`. */
export function createView(canvas: HTMLCanvasElement, context: WebGL2RenderingContext): CubeView {
	const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
	renderer.toneMapping = NoToneMapping;
	renderer.outputColorSpace = SRGBColorSpace;

	const geometries: BufferGeometry[] = [];
	const geometry = <T extends BufferGeometry>(g: T) => {
		geometries.push(g);
		return g;
	};

	const scene = new Scene();
	const sun = new DirectionalLight('#ffffff', 0.85);
	sun.position.set(0.7, 6, 3.3);
	scene.add(new HemisphereLight('#ffffff', '#ffffff', 2.25), sun);
	const root = new Group();
	scene.add(root);

	const body = geometry(new RoundedBoxGeometry(0.96, 0.96, 0.96, 2, 0.055));
	const bodyMaterial = new MeshStandardMaterial({ color: BODY, roughness: 0.6 });
	const sticker = geometry(new ShapeGeometry(stickerShape(), 3));
	// Without shine: seen from the side it would make red and orange look the same.
	const materials = Object.fromEntries(
		Object.entries(COLOURS).map(([paint, color]) => [paint, new MeshLambertMaterial({ color })])
	) as Record<Paint, MeshLambertMaterial>;

	const stickers: Mesh[] = [];
	const pieces = CUBIES.map((cubie) => {
		const piece = new Group();
		piece.add(new Mesh(body, bodyMaterial));
		for (const i of cubie.stickers) {
			const normal = new Vector3(...STICKERS[i].normal);
			const mesh = new Mesh(sticker, materials.other);
			mesh.position.copy(normal).multiplyScalar(0.485);
			mesh.quaternion.copy(facing(normal));
			stickers[i] = mesh;
			piece.add(mesh);
		}
		root.add(piece);
		return piece;
	});
	const arrow = new TurnArrow(geometry);
	root.add(arrow.group);

	const camera = new PerspectiveCamera(FOV, 1, 1, 30);
	camera.position.z = DISTANCE;
	camera.updateMatrixWorld();

	return {
		camera,
		paint(paints) {
			paints.forEach((paint, i) => (stickers[i].material = materials[paint]));
		},
		draw(player, rotation, still) {
			const { turning, pose } = player;
			const quats = turning
				? pose.during(turning.move, still ? 1 : turnEase(turning.progress))
				: pose.quats;
			pieces.forEach((piece, i) => {
				piece.quaternion.copy(quats[i]);
				piece.position.copy(CUBIES[i].home).applyQuaternion(quats[i]);
			});
			arrow.draw(turning, still);
			root.quaternion.copy(rotation);
			renderer.render(scene, camera);
		},
		resize(width, height) {
			renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			renderer.setSize(width, height, false);
			fit(camera, width, height);
		},
		dispose() {
			for (const g of geometries) g.dispose();
			for (const m of [bodyMaterial, ...Object.values(materials)]) m.dispose();
			arrow.dispose();
			renderer.dispose();
			// Phones allow few contexts at a time, and the browser may keep this one for long.
			renderer.forceContextLoss();
		}
	};
}

/** The cube has the same room at the sides as above and below, whatever is the shorter side. */
export function fit(camera: PerspectiveCamera, width: number, height: number) {
	camera.aspect = width / height;
	const half = Math.tan((FOV * Math.PI) / 360) / Math.min(1, camera.aspect);
	camera.fov = (Math.atan(half) * 360) / Math.PI;
	camera.updateProjectionMatrix();
}
