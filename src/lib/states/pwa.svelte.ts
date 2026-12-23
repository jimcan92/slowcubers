import { dev, version } from '$app/env';
import { resolve } from '$app/paths';

/** Chrome's install event; not in TypeScript's DOM types. */
export interface InstallPromptEvent extends Event {
	prompt(): Promise<unknown>;
}

/** How this browser can install the app: its own prompt, or steps the user follows. */
export type InstallWay = 'prompt' | 'ios' | 'in-app' | 'menu';

const HIDDEN = 'slowcubers:install-hidden';

/** The way to install that a browser without a prompt has, read from its user agent. */
export function manualInstall(ua: string, touchPoints: number): InstallWay | undefined {
	// Facebook, Messenger and Instagram open links in their own browser, which cannot install.
	if (/FBAN|FBAV|Instagram/.test(ua)) return 'in-app';
	// iPads say they are Macs; Macs have no touch screen.
	if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios';
	// Firefox never tells the page, and Chrome is silent while it takes the app for installed, which
	// it still is when only its icon was removed. The menu of the browser works in both.
	if (/Android/.test(ua)) return 'menu';
}

/**
 * Kit would register plain `/service-worker.js`, but the CDN keeps that file for hours, so browsers
 * would miss a deploy. A URL per version is never stale, and replaces the worker of the same scope.
 */
export function registerWorker() {
	if (dev || !('serviceWorker' in navigator)) return;
	const register = async () => {
		try {
			const url = `${resolve('/')}service-worker.js?v=${encodeURIComponent(version)}`;
			await navigator.serviceWorker.register(url, { type: 'module' });
		} catch {
			// The site works without it, only not offline.
		}
	};
	// After the load, so saving the files for offline use does not slow the page down.
	if (document.readyState === 'complete') void register();
	else window.addEventListener('load', register, { once: true });
}

export class PwaState {
	/** Opened from the home screen or as an app window. */
	standalone = $state(false);
	/** The dialog that explains installing is open. */
	dialog = $state(false);
	/** The user does not want the buttons outside the settings. */
	hidden = $state(false);
	private event = $state.raw<InstallPromptEvent>();
	private manual = $state<InstallWay>();
	private started = false;
	private persisted = false;
	private installed = $state(false);

	/** Undefined when already installed or when this browser cannot install. */
	readonly install = $derived<InstallWay | undefined>(
		this.standalone || this.installed ? undefined : this.event ? 'prompt' : this.manual
	);

	/** Show the buttons that everyone sees. The settings always have theirs. */
	readonly offered = $derived(!!this.install && !this.hidden);

	/** Browser only. The listeners stay for the life of the page. */
	start() {
		if (this.started) return;
		this.started = true;
		this.manual = manualInstall(navigator.userAgent, navigator.maxTouchPoints);
		try {
			this.hidden = localStorage.getItem(HIDDEN) === '1';
		} catch {
			// Storage is blocked: the buttons show.
		}
		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			this.event = e as InstallPromptEvent;
			this.installed = false;
		});
		window.addEventListener('appinstalled', () => {
			this.event = undefined;
			this.installed = true;
			this.dialog = false;
		});

		const display = window.matchMedia('(display-mode: standalone)');
		const update = () => {
			const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
			const before = this.standalone;
			this.standalone = display.matches || ios;
			if (this.standalone && !before) this.persist();
		};
		update();
		display.addEventListener('change', update);
	}

	/** Show the browser's install prompt. Each event works once; Chrome sends another if it can. */
	async prompt() {
		const event = this.event;
		this.event = undefined;
		this.dialog = false;
		try {
			await event?.prompt();
		} catch {
			// The browser refused; nothing to undo.
		}
	}

	hide() {
		this.hidden = true;
		this.dialog = false;
		try {
			localStorage.setItem(HIDDEN, '1');
		} catch {
			// Then only until the next visit.
		}
	}

	/** Ask the browser not to evict the saved solves. */
	private persist() {
		if (this.persisted) return;
		this.persisted = true;
		navigator.storage?.persist?.().catch(() => {});
	}
}

export const pwa = new PwaState();
