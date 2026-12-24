import { PerspectiveCamera, type Quaternion } from 'three';
import { vi } from 'vitest';
import type { Player } from '#lib/cube3d/player.ts';
import type { CubeView } from '#lib/cube3d/scene.ts';

/** Stands in for the drawing of the cube, as tests have no WebGL. */
export function fakeView() {
	const camera = new PerspectiveCamera(30, 1, 1, 30);
	camera.position.z = 11.5;
	camera.updateMatrixWorld();
	return {
		camera,
		paint: vi.fn<CubeView['paint']>(),
		draw: vi.fn<(player: Player, rotation: Quaternion, still: boolean) => void>(),
		resize: vi.fn<CubeView['resize']>(),
		dispose: vi.fn<CubeView['dispose']>()
	};
}

/** Pretend that the browser has WebGL. Gives what tells that the context was let go. */
export function fakeContext() {
	const loseContext = vi.fn();
	const context = { getExtension: () => ({ loseContext }) };
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
	return loseContext;
}

/** A canvas of this size on the screen; happy-dom lays nothing out. */
export function fakeSize(width: number, height: number) {
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
		new DOMRect(0, 0, width, height)
	);
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
}
