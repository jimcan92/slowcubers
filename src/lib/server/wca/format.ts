/** WCA export values (see the export README): time = centiseconds, 333fm = moves, 333mbf = multi. */

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** `2026-12-17` or an ISO timestamp -> `December 17, 2026` (UTC date). */
export function formatExportDate(date: string | Date): string {
	const d =
		typeof date === 'string' ? new Date(date.length === 10 ? `${date}T00:00:00Z` : date) : date;
	if (Number.isNaN(d.getTime())) return String(date);
	return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** The notice the WCA export's "Allowed Use" section requires on every page that shows its data. */
export function wcaAttribution(exportDate: string | Date): string {
	return (
		'This information is based on competition results owned and maintained by the World Cube ' +
		'Association, published at https://worldcubeassociation.org/results as of ' +
		`${formatExportDate(exportDate)}.`
	);
}

function centis(value: number): string {
	const total = Math.round(value);
	const cs = total % 100;
	const s = Math.floor(total / 100) % 60;
	const m = Math.floor(total / 6000);
	const pad = (n: number) => String(n).padStart(2, '0');
	return m > 0 ? `${m}:${pad(s)}.${pad(cs)}` : `${s}.${pad(cs)}`;
}

function multi(value: number): string {
	const v = String(value).padStart(10, '0');
	if (v.startsWith('1')) {
		const solved = 99 - Number(v.slice(1, 3));
		const attempted = Number(v.slice(3, 5));
		return `${solved}/${attempted}`;
	}
	const diff = 99 - Number(v.slice(1, 3));
	const seconds = Number(v.slice(3, 8));
	const missed = Number(v.slice(8, 10));
	const solved = diff + missed;
	const attempted = solved + missed;
	if (seconds === 99999) return `${solved}/${attempted}`;
	const m = Math.floor(seconds / 60);
	const s = seconds % 60;
	const time = m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}`;
	return `${solved}/${attempted} ${time}`;
}

/** Display string for an official result, or null when there is none. */
export function formatWcaResult(
	eventId: string,
	value: number | null | undefined,
	type: 'single' | 'average'
): string | null {
	if (value == null || value === 0) return null;
	if (value === -1) return 'DNF';
	if (value === -2) return 'DNS';
	if (eventId === '333fm') return type === 'average' ? (value / 100).toFixed(2) : String(value);
	if (eventId === '333mbf' || eventId === '333mbo') return multi(value);
	return centis(value);
}

export const wcaPersonUrl = (wcaId: string) =>
	`https://www.worldcubeassociation.org/persons/${encodeURIComponent(wcaId)}`;
