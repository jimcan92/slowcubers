import { defaultSessionId, type StoredSession, type StoredSolve } from './db.ts';
import { EVENTS, eventLabel, type EventId } from './events.ts';
import { knownTime, possiblePenalty } from './import.ts';

/** Writes the file that csTimer exports and imports. `import.ts` reads it. */

/** csTimer's scramble type for each event. 3x3 is what a session without one is. */
const SCRAMBLE_TYPES: Record<EventId, string | undefined> = {
	'333': undefined,
	'222': '222so',
	'444': '444wca',
	'555': '555wca',
	'666': '666wca',
	'777': '777wca',
	'333oh': '333oh',
	'333bf': '333ni',
	'333fm': '333fm',
	pyram: 'pyrso',
	skewb: 'skbso',
	minx: 'mgmp',
	sq1: 'sqrs',
	clock: 'clkwca',
	'444bf': '444bld',
	'555bf': '555bld',
	'333mbf': 'r3ni'
};

const FLAGS = { none: 0, plus2: 2000, dnf: -1 };

function toRow(s: StoredSolve) {
	const time = knownTime(s);
	return [
		// csTimer has FMC as seconds: 28 moves are 28.00.
		[FLAGS[possiblePenalty(s)], s.eventId === '333fm' ? time * 10 : time],
		s.scramble,
		s.comment ?? '',
		Math.floor(s.createdAt / 1000)
	];
}

interface Group {
	eventId: EventId;
	name: string;
	createdAt: number;
	solves: StoredSolve[];
}

/** `solves`: those to export, in any order. A session without solves is left out. */
export function csTimerFile(solves: StoredSolve[], sessions: StoredSession[]): string {
	const known = new Map(sessions.map((s) => [s.id, s]));
	const order = new Map<string, number>(EVENTS.map((e, i) => [e.id, i]));
	const groups = new Map<string, Group>();
	for (const s of solves) {
		if (!order.has(s.eventId)) continue;
		const key = `${s.eventId}\n${s.sessionId}`;
		let group = groups.get(key);
		if (!group) {
			const session = known.get(s.sessionId);
			const isDefault = s.sessionId === defaultSessionId(s.eventId);
			group = {
				eventId: s.eventId as EventId,
				name: session?.name ?? (isDefault ? 'Session 1' : 'Session'),
				createdAt: session?.createdAt ?? s.createdAt,
				solves: []
			};
			groups.set(key, group);
		}
		group.solves.push(s);
	}
	const list = [...groups.values()].sort(
		(a, b) => order.get(a.eventId)! - order.get(b.eventId)! || a.createdAt - b.createdAt
	);

	// csTimer lists sessions by name only, and every event has a "Session 1".
	const eventsNamed = new Map<string, Set<EventId>>();
	for (const g of list) {
		eventsNamed.set(g.name, (eventsNamed.get(g.name) ?? new Set()).add(g.eventId));
	}
	const nameOf = (g: Group) =>
		eventsNamed.get(g.name)!.size > 1 ? `${g.name} (${eventLabel(g.eventId)})` : g.name;

	const file: Record<string, unknown> = {};
	const sessionData: Record<number, unknown> = {};
	list.forEach((g, i) => {
		const scrType = SCRAMBLE_TYPES[g.eventId];
		file[`session${i + 1}`] = g.solves.sort((a, b) => a.createdAt - b.createdAt).map(toRow);
		sessionData[i + 1] = { name: nameOf(g), opt: scrType ? { scrType } : {} };
	});
	file.properties = {
		sessionData: JSON.stringify(sessionData),
		// csTimer shows 15 sessions unless told that there are more.
		sessionN: Math.max(15, list.length)
	};
	return JSON.stringify(file);
}

/** `slowcubers-2026-12-25.txt`, by the clock of the device. */
export function exportName(now = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `slowcubers-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.txt`;
}
