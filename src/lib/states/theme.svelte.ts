/** Keep in sync with the themes in src/app.css. */
export const THEMES = [
	{ id: 'slowcubers-light', label: 'Light' },
	{ id: 'slowcubers-dark', label: 'Dark' },
	{ id: 'cupcake', label: 'Cupcake' },
	{ id: 'synthwave', label: 'Synthwave' },
	{ id: 'forest', label: 'Forest' }
] as const;

export const SYSTEM = 'system';
const KEY = 'slowcubers:theme';
const LEGACY: Record<string, string> = { light: 'slowcubers-light', dark: 'slowcubers-dark' };

class ThemeState {
	/** A theme id, or `system` to follow the OS light/dark setting. */
	current = $state<string>(SYSTEM);

	load() {
		const saved = localStorage.getItem(KEY);
		if (saved && LEGACY[saved]) this.set(LEGACY[saved]);
		else this.current = saved ?? SYSTEM;
	}

	set(id: string) {
		this.current = id;
		if (id === SYSTEM) {
			localStorage.removeItem(KEY);
			document.documentElement.removeAttribute('data-theme');
		} else {
			localStorage.setItem(KEY, id);
			document.documentElement.setAttribute('data-theme', id);
		}
	}
}

export const theme = new ThemeState();
