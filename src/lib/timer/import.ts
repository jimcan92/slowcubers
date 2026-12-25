import type { SlowCubersDb, StoredSolve } from './db.ts';
import type { EventId } from './events.ts';
import type { Penalty } from './machine.ts';
import { canHave, hasNoTime } from './stats.ts';

/** Reads the export files of csTimer and Twisty Timer. */

export interface ImportedSolve {
	clientId: string;
	/** Raw time in ms before penalties (centimoves for FMC). */
	timeMs: number;
	penalty: Penalty;
	scramble: string;
	comment?: string;
	createdAt: number;
}

export interface ImportedSession {
	id: string;
	eventId: EventId;
	name: string;
	/** Oldest first. */
	solves: ImportedSolve[];
}

export interface ParsedImport {
	source: 'csTimer' | 'Twisty Timer';
	sessions: ImportedSession[];
	/** Puzzles and trainers SlowCubers does not have. */
	skipped: { name: string; count: number }[];
	/** Rows that made no sense. */
	unreadable: number;
}

/** The file is not an export we can read. The message is shown to the user. */
export class ImportError extends Error {}

interface RawSolve {
	timeMs: number;
	penalty: Penalty;
	scramble: string;
	comment: string;
	/** 0 when the file has no date. */
	at: number;
	/** The time the id is made of, when it is not `timeMs`. */
	idTime?: number;
}

interface RawSession {
	eventId: EventId;
	name: string;
	solves: RawSolve[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** As many as a move count here can have (see parseTimeInput). */
const MAX_MOVES = 99;
const MAX_COMMENT = 200;
const NOT_AN_EXPORT =
	'This does not look like a csTimer or Twisty Timer export. Export to a file there, then choose that file here.';

/** csTimer scramble types that are a WCA event. A session without one is 3x3. */
const CSTIMER_EVENTS: Record<string, EventId> = {
	'333': '333',
	'333o': '333',
	'222so': '222',
	'222o': '222',
	'2223': '222',
	'444wca': '444',
	'444m': '444',
	'555wca': '555',
	'666wca': '666',
	'777wca': '777',
	'333oh': '333oh',
	'333ni': '333bf',
	'333fm': '333fm',
	'444bld': '444bf',
	'555bld': '555bf',
	r3ni: '333mbf',
	clkwca: 'clock',
	mgmp: 'minx',
	pyrso: 'pyram',
	skbso: 'skewb',
	sqrs: 'sq1'
};

const TWISTY_EVENTS: Record<string, EventId> = {
	'222': '222',
	'333': '333',
	'444': '444',
	'555': '555',
	'666': '666',
	'777': '777',
	mega: 'minx',
	pyra: 'pyram',
	skewb: 'skewb',
	clock: 'clock',
	sq1: 'sq1'
};

/** Twisty Timer has no OH or BLD puzzles: cubers make a category for them. */
function twistyEvent(puzzle: string, category: string): EventId | undefined {
	const base = TWISTY_EVENTS[puzzle];
	if (base === '333' && /^(oh|one.?hand(ed)?)$/i.test(category)) return '333oh';
	if (/^(bld|bf|blind(folded)?)$/i.test(category)) {
		if (base === '333') return '333bf';
		if (base === '444') return '444bf';
		if (base === '555') return '555bf';
	}
	return base;
}

/** Stable 128-bit id in UUID form: importing the same solve again gives the same id. */
function stableId(text: string): string {
	const hex = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x3c6ef372]
		.map((seed) => {
			let h = seed;
			for (let i = 0; i < text.length; i++) {
				h = Math.imul(h ^ text.charCodeAt(i), 0x5bd1e995);
				h = (h << 13) | (h >>> 19);
			}
			h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
			h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
			return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
		})
		.join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function validTime(ms: number): boolean {
	return Number.isFinite(ms) && ms > 0 && ms < DAY_MS;
}

function asObject(value: unknown): Record<string, unknown> {
	if (typeof value === 'string') {
		try {
			return asObject(JSON.parse(value));
		} catch {
			return {};
		}
	}
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function asArray(value: unknown): unknown[] {
	if (typeof value === 'string') {
		try {
			return asArray(JSON.parse(value));
		} catch {
			return [];
		}
	}
	return Array.isArray(value) ? value : [];
}

type Result = Pick<StoredSolve, 'timeMs' | 'penalty' | 'eventId'>;

/** 0 for a DNF without a time, and for a move count that cannot be, as older imports made of DNFs. */
export function knownTime(s: Result): number {
	return hasNoTime(s) || (s.eventId === '333fm' && s.timeMs > MAX_MOVES * 100) ? 0 : s.timeMs;
}

/** FMC has no +2, but older versions could give it one. */
export function possiblePenalty(s: Result): Penalty {
	return canHave(s, s.penalty) ? s.penalty : 'none';
}

/**
 * The same for a solve and its copy in a file, which has only the second it was made in. Not the
 * penalty: that may have been changed since the file was made.
 */
function contentKey(s: Result & Pick<StoredSolve, 'scramble' | 'createdAt'>): string {
	const second = Math.floor(s.createdAt / 1000);
	return [second, knownTime(s), s.scramble.trim()].join('|');
}

function cutComment(text: unknown): string {
	if (typeof text !== 'string') return '';
	// Not in the middle of an emoji.
	return text
		.trim()
		.slice(0, MAX_COMMENT)
		.replace(/[\uD800-\uDBFF]$/, '');
}

class Skipped {
	private counts = new Map<string, number>();
	add(name: string, count = 1) {
		this.counts.set(name, (this.counts.get(name) ?? 0) + count);
	}
	get list() {
		return [...this.counts].map(([name, count]) => ({ name, count }));
	}
}

function parseCsTimer(text: string): ParsedImport {
	let data: Record<string, unknown>;
	try {
		data = asObject(JSON.parse(text));
	} catch {
		throw new ImportError(NOT_AN_EXPORT);
	}
	const keys = Object.keys(data)
		.map((k) => /^session(\d+)$/.exec(k)?.[1])
		.filter((k): k is string => k !== undefined)
		.sort((a, b) => Number(a) - Number(b));
	if (!keys.length) throw new ImportError(NOT_AN_EXPORT);

	const info = asObject(asObject(data.properties).sessionData);
	const skipped = new Skipped();
	const sessions: RawSession[] = [];
	let unreadable = 0;
	for (const key of keys) {
		const rows = asArray(data[`session${key}`]);
		if (!rows.length) continue;
		const meta = asObject(info[key]);
		const type = String(asObject(meta.opt).scrType ?? '333');
		// Sessions nobody named are just their number.
		const named = typeof meta.name === 'string' && !/^\d*$/.test(meta.name.trim());
		const name = named ? String(meta.name).trim() : `csTimer ${key}`;
		const eventId = Object.hasOwn(CSTIMER_EVENTS, type) ? CSTIMER_EVENTS[type] : undefined;
		if (!eventId) {
			skipped.add(name, rows.length);
			continue;
		}
		const solves: RawSolve[] = [];
		for (const row of rows) {
			const [result, scramble, comment, seconds] = Array.isArray(row) ? row : [];
			const [flag, raw] = Array.isArray(result) ? result : [];
			let timeMs = Math.round(Number(raw));
			let idTime: number | undefined;
			const fm = eventId === '333fm';
			if (fm) {
				// Older versions kept the seconds of a DNF: its id must stay the same.
				if (flag === -1) idTime = validTime(timeMs) ? timeMs : 0;
				// FMC is typed as "28" and stored as 28 seconds.
				const moves = timeMs / 1000;
				timeMs = Number.isInteger(moves) && moves <= MAX_MOVES ? moves * 100 : NaN;
			}
			if (typeof flag !== 'number' || (flag !== -1 && !validTime(timeMs))) {
				unreadable++;
				continue;
			}
			if (flag > 0 && flag !== 2000 && !fm) {
				// Several +2s on one solve: keep the total, as there is only one +2 here.
				timeMs += flag - 2000;
			}
			solves.push({
				timeMs: validTime(timeMs) ? timeMs : 0,
				penalty: flag === -1 ? 'dnf' : flag > 0 ? 'plus2' : 'none',
				scramble: typeof scramble === 'string' ? scramble.trim() : '',
				comment: cutComment(comment),
				idTime,
				at: typeof seconds === 'number' && seconds > 0 ? Math.round(seconds * 1000) : 0
			});
		}
		sessions.push({ eventId, name, solves });
	}
	return finish('csTimer', sessions, skipped, unreadable);
}

/**
 * Rows of `"a";"b";"c"`. Twisty Timer does not escape quotes in comments, so a quote only
 * closes a field when a separator, a line end or the end of the file follows.
 */
function quotedRows(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let i = 0;
	while (i < text.length) {
		if (text[i] === '\n' || text[i] === '\r') {
			if (row.length) rows.push(row);
			row = [];
			i++;
			continue;
		}
		if (text[i] === ';') {
			i++;
			continue;
		}
		let field = '';
		if (text[i] === '"') {
			i++;
			while (i < text.length) {
				if (text[i] === '"' && /^(;"|\r?\n"|\s*$)/.test(text.slice(i + 1, i + 4))) break;
				field += text[i++];
			}
			i++;
		} else {
			while (i < text.length && text[i] !== ';' && text[i] !== '\n') field += text[i++];
		}
		row.push(field);
	}
	if (row.length) rows.push(row);
	return rows;
}

function clockTime(text: string): number {
	const m = /^(?:(?:(\d+):)?(\d+):)?(\d+(?:\.\d+)?)\+?$/.exec(text.trim());
	if (!m) return NaN;
	return Math.round((Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3])) * 1000);
}

function parseTwistyBackup(body: string): ParsedImport {
	const skipped = new Skipped();
	const sessions = new Map<string, RawSession>();
	let unreadable = 0;
	for (const row of quotedRows(body)) {
		const [puzzle, category = '', time, date, scramble = '', flag, comment] = row;
		const penalty: Penalty = flag === '1' ? 'plus2' : flag === '2' ? 'dnf' : 'none';
		// The +2 is already inside the stored time.
		const timeMs = Number(time) - (penalty === 'plus2' ? 2000 : 0);
		if (row.length < 6 || (penalty !== 'dnf' && !validTime(timeMs))) {
			unreadable++;
			continue;
		}
		const eventId = twistyEvent(puzzle, category);
		if (!eventId) {
			skipped.add(puzzle);
			continue;
		}
		const name =
			/^normal$/i.test(category) || !category ? 'Twisty Timer' : `Twisty Timer ${category}`;
		const key = `${eventId}\n${name}`;
		let session = sessions.get(key);
		if (!session) sessions.set(key, (session = { eventId, name, solves: [] }));
		session.solves.push({
			timeMs: validTime(timeMs) ? Math.round(timeMs) : 0,
			penalty,
			scramble: scramble === 'null' ? '' : scramble.trim(),
			comment: comment === 'null' ? '' : cutComment(comment),
			at: Number(date) > 0 ? Number(date) : 0
		});
	}
	return finish('Twisty Timer', [...sessions.values()], skipped, unreadable);
}

function parseTwistyPuzzle(text: string, eventId: EventId): ParsedImport {
	const solves: RawSolve[] = [];
	let unreadable = 0;
	for (const [time = '', scramble = '', date = '', flag] of quotedRows(text)) {
		const timeMs = clockTime(time);
		const dnf = flag === 'DNF';
		if (!dnf && !validTime(timeMs)) {
			unreadable++;
			continue;
		}
		solves.push({
			timeMs: validTime(timeMs) ? timeMs : 0,
			penalty: dnf ? 'dnf' : 'none',
			scramble: scramble.trim(),
			comment: '',
			at: Date.parse(date) || 0
		});
	}
	if (!solves.length) throw new ImportError(NOT_AN_EXPORT);
	return finish(
		'Twisty Timer',
		[{ eventId, name: 'Twisty Timer', solves }],
		new Skipped(),
		unreadable
	);
}

function finish(
	source: ParsedImport['source'],
	raw: RawSession[],
	skipped: Skipped,
	unreadable: number
): ParsedImport {
	const seen = new Map<string, number>();
	/** The nth time the same text appears in this file: real twins stay apart. */
	const nth = (text: string) => {
		const n = (seen.get(text) ?? 0) + 1;
		seen.set(text, n);
		return n === 1 ? text : `${text}#${n}`;
	};
	const sessions = raw
		.filter((s) => s.solves.length)
		.map((s): ImportedSession => {
			// Undated solves go first, one ms apart, in file order.
			const sorted = s.solves
				.map((solve, i) => ({ solve, i }))
				.sort((a, b) => a.solve.at - b.solve.at || a.i - b.i);
			const firstDate = sorted.find((x) => x.solve.at > 0)?.solve.at ?? Date.now();
			let previous = firstDate - s.solves.length - 1;
			return {
				id: stableId(nth(`session|${source}|${s.eventId}|${s.name}`)),
				eventId: s.eventId,
				name: s.name.slice(0, 40),
				solves: sorted.map(({ solve }) => {
					previous = Math.max(previous + 1, solve.at);
					return {
						clientId: stableId(
							nth(
								[source, s.eventId, solve.at, solve.idTime ?? solve.timeMs, solve.scramble].join(
									'|'
								)
							)
						),
						timeMs: solve.timeMs,
						penalty: possiblePenalty({ ...solve, eventId: s.eventId }),
						scramble: solve.scramble,
						...(solve.comment && { comment: solve.comment }),
						createdAt: previous
					};
				})
			};
		});
	if (!sessions.length && !skipped.list.length) {
		throw new ImportError('There are no solves in this file.');
	}
	return { source, sessions, skipped: skipped.list, unreadable };
}

/** Read an export file. `currentEvent` is used for Twisty Timer's one-puzzle export. */
export function parseImport(text: string, currentEvent: EventId): ParsedImport {
	const body = text.replace(/^\uFEFF/, '').trim();
	if (body.startsWith('{')) return parseCsTimer(body);
	if (/^Puzzle,Category,/.test(body)) return parseTwistyBackup(body.replace(/^[^\n]*\n?/, ''));
	if (/^"?[\d:.]+"?;/.test(body)) return parseTwistyPuzzle(body, currentEvent);
	throw new ImportError(NOT_AN_EXPORT);
}

/**
 * Finds the solves of a file that an event does not have. One that came from a file has the id made
 * of its content. One made here has another id, so it is known by what it is; each counts for one
 * solve of the file, so real twins stay apart.
 */
async function finder(db: SlowCubersDb, eventId: EventId, sessions: ImportedSession[]) {
	const rows = await db.solves.where('eventId').equals(eventId).toArray();
	const here = new Set(rows.map((s) => s.clientId));
	const inFile = new Set(sessions.flatMap((s) => s.solves.map((x) => x.clientId)));
	const others = new Map<string, number>();
	for (const s of rows) {
		if (inFile.has(s.clientId) || !db.shows(s)) continue;
		const key = contentKey(s);
		others.set(key, (others.get(key) ?? 0) + 1);
	}
	return (solve: ImportedSolve) => {
		if (here.has(solve.clientId)) return false;
		const key = contentKey({ ...solve, eventId });
		const same = others.get(key) ?? 0;
		if (same) others.set(key, same - 1);
		return !same;
	};
}

/** Store the solves that are not here yet. Solves the user deleted stay deleted. */
export async function importSolves(
	db: SlowCubersDb,
	parsed: ParsedImport
): Promise<{ added: number; duplicates: number }> {
	let added = 0;
	let duplicates = 0;
	await db.transaction('rw', db.solves, db.sessions, async () => {
		const finders = new Map<EventId, (solve: ImportedSolve) => boolean>();
		for (const s of parsed.sessions) {
			let isNew = finders.get(s.eventId);
			if (!isNew) {
				const sessions = parsed.sessions.filter((x) => x.eventId === s.eventId);
				finders.set(s.eventId, (isNew = await finder(db, s.eventId, sessions)));
			}
			const fresh = s.solves.filter(isNew);
			duplicates += s.solves.length - fresh.length;
			if (!fresh.length) continue;
			if (!(await db.sessions.get(s.id))) {
				await db.sessions.add({
					id: s.id,
					eventId: s.eventId,
					name: s.name,
					createdAt: Date.now()
				});
			}
			await db.solves.bulkAdd(
				fresh.map((x): StoredSolve => ({
					...x,
					eventId: s.eventId,
					sessionId: s.id,
					inspectionMs: null,
					source: 'import',
					syncedAt: null,
					deleted: false
				}))
			);
			added += fresh.length;
		}
	});
	return { added, duplicates };
}
