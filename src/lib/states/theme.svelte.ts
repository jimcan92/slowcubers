/** Keep in sync with the `themes:` list in src/app.css. */
export const THEMES = [
	{ id: 'light', label: 'Light' },
	{ id: 'dark', label: 'Dark' },
	{ id: 'cupcake', label: 'Cupcake' },
	{ id: 'synthwave', label: 'Synthwave' },
	{ id: 'forest', label: 'Forest' }
] as const;

export const SYSTEM = 'system';
const KEY = 'slowcubers:theme';

class ThemeState {
	/** A theme id, or `system` to follow the OS light/dark setting. */
	current = $state<string>(SYSTEM);

	load() {
		this.current = localStorage.getItem(KEY) ?? SYSTEM;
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
