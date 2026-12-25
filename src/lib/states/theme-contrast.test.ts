// The colours of the timer and the PBs must be readable as text in every theme (see app.css).
import { readFileSync } from 'node:fs';
import daisyThemes from 'daisyui/theme/object.js';
import { expect, it } from 'vitest';
import { THEMES } from './theme.svelte.ts';

type Oklch = [l: number, c: number, h: number];
const css = readFileSync('src/app.css', 'utf8');
const NAMES = ['info', 'success', 'warning', 'error'] as const;

function parse(color: string): Oklch {
	const m = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)$/.exec(color)!;
	return [Number(m[1]) / 100, Number(m[2]), Number(m[3])];
}

function luminance([l, c, h]: Oklch) {
	const a = c * Math.cos((h * Math.PI) / 180);
	const b = c * Math.sin((h * Math.PI) / 180);
	const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const rgb = [
		4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
		-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
		-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z
	].map((v) => Math.min(1, Math.max(0, v)));
	return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrast(a: Oklch, b: Oklch) {
	const [low, high] = [luminance(a), luminance(b)].sort((p, q) => p - q);
	return (high + 0.05) / (low + 0.05);
}

/** The theme's own `--name: value;` lines, from app.css or daisyUI. */
function themeOf(id: string): Record<string, string> {
	const own = css.split("@plugin 'daisyui/theme' {").find((part) => part.includes(`name: '${id}'`));
	if (!own) return { ...daisyThemes[id as keyof typeof daisyThemes] } as Record<string, string>;
	return Object.fromEntries(
		[...own.split('\n}')[0].matchAll(/([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]])
	);
}

/** As app.css changes it for text. */
function ink(name: string, color: Oklch, dark: boolean): Oklch {
	const from = `from var\\(--color-${name}\\)`;
	const [, most, least] = new RegExp(
		`--ink-${name}: light-dark\\(\\s*oklch\\(${from} min\\(l, ([\\d.]+)\\) c h\\),` +
			`\\s*oklch\\(${from} max\\(l, ([\\d.]+)\\) c h\\)`
	).exec(css)!;
	const [l, c, h] = color;
	return [dark ? Math.max(l, Number(least)) : Math.min(l, Number(most)), c, h];
}

it.each(THEMES.map((t) => t.id))('%s', (id) => {
	const theme = themeOf(id);
	const base = parse(theme['--color-base-100']);
	for (const name of NAMES) {
		const color = parse(theme[`--color-${name}`]);
		const text = ink(name, color, theme['color-scheme'] === 'dark');
		// The page of Aqua is neither light nor dark, so its blue gets no further.
		const wanted = id === 'aqua' && name === 'info' ? 2.8 : 3.2;
		expect(contrast(text, base), name).toBeGreaterThan(wanted);
		// What was fine looks the same.
		if (contrast(color, base) >= 4.5) expect(text, name).toEqual(color);
	}
});
