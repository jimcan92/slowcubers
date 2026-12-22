/** Chrome's install event; not in TypeScript's DOM types. */
export interface InstallPromptEvent extends Event {
	prompt(): Promise<unknown>;
}

/** How this browser can install the app: its own prompt, or steps the user follows. */
export type InstallWay = 'prompt' | 'ios' | 'in-app';

/** The way to install that a browser without a prompt has, read from its user agent. */
export function manualInstall(ua: string, touchPoints: number): InstallWay | undefined {
	// Facebook, Messenger and Instagram open links in their own browser, which cannot install.
	if (/FBAN|FBAV|Instagram/.test(ua)) return 'in-app';
	// iPads say they are Macs; Macs have no touch screen.
	if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios';
}

export class PwaState {
	/** Opened from the home screen or as an app window. */
	standalone = $state(false);
	private event = $state.raw<InstallPromptEvent>();
	private manual = $state<InstallWay>();
	private started = false;
	private persisted = false;

	/** Undefined when already installed or when this browser cannot install. */
	readonly install = $derived<InstallWay | undefined>(
		this.standalone ? undefined : this.event ? 'prompt' : this.manual
	);

	/** Browser only. The listeners stay for the life of the page. */
	start() {
		if (this.started) return;
		this.started = true;
		this.manual = manualInstall(navigator.userAgent, navigator.maxTouchPoints);
		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			this.event = e as InstallPromptEvent;
		});
		window.addEventListener('appinstalled', () => (this.event = undefined));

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
		try {
			await event?.prompt();
		} catch {
			// The browser refused; nothing to undo.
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
