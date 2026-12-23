/** Our own links, `/?from=<id>`, to see which one brings people. */
export const SOURCES = [
	{ id: 'fb-group', label: 'Facebook group' },
	{ id: 'fb-page', label: 'Facebook page' },
	{ id: 'messenger', label: 'Messenger' },
	{ id: 'qr', label: 'QR code' }
] as const;

export type SourceId = (typeof SOURCES)[number]['id'];

/** What a device does for the first time on a day: these are all the rows a day can have. */
export const METRICS = [
	'open',
	'new',
	'solve',
	'installed',
	'from:fb-group',
	'from:fb-page',
	'from:messenger',
	'from:qr'
] as const satisfies ('open' | 'new' | 'solve' | 'installed' | `from:${SourceId}`)[];

export type Metric = (typeof METRICS)[number];

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The day in Manila (always UTC+8), as `2026-12-31`. */
export function manilaDay(time: number): string {
	return new Date(time + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}
