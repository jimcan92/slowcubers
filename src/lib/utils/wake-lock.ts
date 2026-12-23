/**
 * Keeps the screen awake (Screen Wake Lock API): during a solve, or always when the user asks.
 *
 * `keepAwake(true)` asks for a screen wake lock and asks again whenever the page becomes
 * visible (the browser drops the lock when the tab is hidden). `keepAwake(false)` releases it.
 * Unsupported browsers, insecure contexts and refusals (e.g. NotAllowedError) are ignored:
 * the returned promise never rejects, so the timer never waits on or breaks because of it.
 */
let wanted = false;
let sentinel: WakeLockSentinel | null = null;
let pending: Promise<void> | null = null;
let listening = false;

export const canKeepAwake = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

function acquire(): Promise<void> {
	if (!wanted || sentinel || !canKeepAwake()) return Promise.resolve();
	if (pending) return pending;
	pending = (async () => {
		try {
			const lock = await navigator.wakeLock.request('screen');
			if (!wanted) {
				await lock.release().catch(() => {});
				return;
			}
			sentinel = lock;
			lock.addEventListener('release', () => {
				if (sentinel === lock) sentinel = null;
			});
		} catch {
			// Not allowed, not supported or not visible: the timer works without it.
		} finally {
			pending = null;
		}
	})();
	return pending;
}

function onvisibilitychange() {
	if (document.visibilityState === 'visible') void acquire();
}

export function keepAwake(on: boolean): Promise<void> {
	wanted = on;
	if (!listening && typeof document !== 'undefined') {
		document.addEventListener('visibilitychange', onvisibilitychange);
		listening = true;
	}
	if (on) return acquire();
	const lock = sentinel;
	sentinel = null;
	return lock ? lock.release().catch(() => {}) : Promise.resolve();
}
