/**
 * Full screen and on its side, for the two-hand timer. Both only when the browser allows it: iPhones
 * do neither, and full screen needs a tap. A refusal is ignored.
 */
let wanted = false;

/** `lock` is not in every browser, nor in TypeScript's types. */
type Orientation = ScreenOrientation & { lock?: (to: 'landscape') => Promise<void> };

/** Does nothing when it was asked for already. */
export async function goSideways(): Promise<void> {
	if (wanted) return;
	wanted = true;
	try {
		await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
	} catch {
		// The page works in a normal window too.
	}
	try {
		// Only allowed in full screen, or in the installed app.
		if (wanted) await (screen.orientation as Orientation).lock?.('landscape');
	} catch {
		// Upright screens turn the content instead (see app.css).
	}
	// The page was left while the browser was asked.
	if (!wanted) await undo();
}

/** For the links to the two-hand timer: the tap itself must ask. */
export function goSidewaysOnTap(e: MouseEvent) {
	// The page opens somewhere else.
	if (e.ctrlKey || e.metaKey || e.shiftKey) return;
	void goSideways();
}

export async function leaveSideways(): Promise<void> {
	if (!wanted) return;
	wanted = false;
	await undo();
}

async function undo() {
	try {
		screen.orientation.unlock();
	} catch {
		// Never locked.
	}
	try {
		if (document.fullscreenElement) await document.exitFullscreen();
	} catch {
		// Left already.
	}
}
