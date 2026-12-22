/** Keep in sync with the themes in src/app.css. */
export const THEMES = [
	{ id: 'slowcubers-light', label: 'SlowCubers Light' },
	{ id: 'slowcubers-dark', label: 'SlowCubers Dark' },
	{ id: 'light', label: 'Light' },
	{ id: 'dark', label: 'Dark' },
	{ id: 'cupcake', label: 'Cupcake' },
	{ id: 'bumblebee', label: 'Bumblebee' },
	{ id: 'emerald', label: 'Emerald' },
	{ id: 'corporate', label: 'Corporate' },
	{ id: 'synthwave', label: 'Synthwave' },
	{ id: 'retro', label: 'Retro' },
	{ id: 'cyberpunk', label: 'Cyberpunk' },
	{ id: 'valentine', label: 'Valentine' },
	{ id: 'halloween', label: 'Halloween' },
	{ id: 'garden', label: 'Garden' },
	{ id: 'forest', label: 'Forest' },
	{ id: 'aqua', label: 'Aqua' },
	{ id: 'lofi', label: 'Lo-Fi' },
	{ id: 'pastel', label: 'Pastel' },
	{ id: 'fantasy', label: 'Fantasy' },
	{ id: 'wireframe', label: 'Wireframe' },
	{ id: 'black', label: 'Black' },
	{ id: 'luxury', label: 'Luxury' },
	{ id: 'dracula', label: 'Dracula' },
	{ id: 'cmyk', label: 'CMYK' },
	{ id: 'autumn', label: 'Autumn' },
	{ id: 'business', label: 'Business' },
	{ id: 'acid', label: 'Acid' },
	{ id: 'lemonade', label: 'Lemonade' },
	{ id: 'night', label: 'Night' },
	{ id: 'coffee', label: 'Coffee' },
	{ id: 'winter', label: 'Winter' },
	{ id: 'dim', label: 'Dim' },
	{ id: 'nord', label: 'Nord' },
	{ id: 'sunset', label: 'Sunset' },
	{ id: 'caramellatte', label: 'Caramellatte' },
	{ id: 'abyss', label: 'Abyss' },
	{ id: 'silk', label: 'Silk' }
] as const;

export const SYSTEM = 'system';
/** Used until the user picks one. Keep in sync with src/app.html. */
export const DEFAULT_THEME = 'slowcubers-dark';
const KEY = 'slowcubers:theme';

class ThemeState {
	/** A theme id, or `system` to follow the OS light/dark setting. */
	current = $state<string>(DEFAULT_THEME);

	load() {
		this.current = localStorage.getItem(KEY) ?? DEFAULT_THEME;
	}

	set(id: string) {
		this.current = id;
		localStorage.setItem(KEY, id);
		if (id === SYSTEM) document.documentElement.removeAttribute('data-theme');
		else document.documentElement.setAttribute('data-theme', id);
	}
}

export const theme = new ThemeState();
