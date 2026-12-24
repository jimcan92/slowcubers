/** Ask for WebGL before the cube is loaded: without it there is nothing to load. */
export function openContext(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
	try {
		return canvas.getContext('webgl2', { alpha: true, antialias: true });
	} catch {
		return null;
	}
}

/** Phones allow few contexts at a time, and the browser may keep an unused one for long. */
export function closeContext(context: WebGL2RenderingContext) {
	context.getExtension('WEBGL_lose_context')?.loseContext();
}
