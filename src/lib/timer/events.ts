/**
 * WCA event ids, with the tnoodle-rs puzzle key that scrambles each one.
 * BLD events use TNoodle's "no inspection" puzzles (random orientation);
 * Multi-BLD asks for one 333ni scramble per cube.
 */
export const EVENTS = [
	{ id: '333', label: '3x3', tnoodle: '333' },
	{ id: '222', label: '2x2', tnoodle: '222' },
	{ id: '444', label: '4x4', tnoodle: '444' },
	{ id: '555', label: '5x5', tnoodle: '555' },
	{ id: '666', label: '6x6', tnoodle: '666' },
	{ id: '777', label: '7x7', tnoodle: '777' },
	{ id: '333oh', label: '3x3 OH', tnoodle: '333' },
	{ id: '333bf', label: '3x3 BLD', tnoodle: '333ni' },
	{ id: '333fm', label: '3x3 FMC', tnoodle: '333fm' },
	{ id: 'pyram', label: 'Pyraminx', tnoodle: 'pyram' },
	{ id: 'skewb', label: 'Skewb', tnoodle: 'skewb' },
	{ id: 'minx', label: 'Megaminx', tnoodle: 'minx' },
	{ id: 'sq1', label: 'Square-1', tnoodle: 'sq1' },
	{ id: 'clock', label: 'Clock', tnoodle: 'clock' },
	{ id: '444bf', label: '4x4 BLD', tnoodle: '444ni' },
	{ id: '555bf', label: '5x5 BLD', tnoodle: '555ni' },
	{ id: '333mbf', label: '3x3 Multi-BLD', tnoodle: '333ni' }
] as const;

export type EventId = (typeof EVENTS)[number]['id'];

const BLD = new Set<string>(['333bf', '444bf', '555bf', '333mbf']);

export function isEventId(id: string): id is EventId {
	return EVENTS.some((e) => e.id === id);
}

export function eventLabel(id: string): string {
	return EVENTS.find((e) => e.id === id)?.label ?? id;
}

/** The tnoodle-rs puzzle key for an event (3x3 for unknown ids). */
export function tnoodleKey(id: string): string {
	return EVENTS.find((e) => e.id === id)?.tnoodle ?? '333';
}

/** Blindfolded events never use inspection (WCA A3). */
export function isBld(id: string): boolean {
	return BLD.has(id);
}

/** Fewest moves is entered by hand (move count), not timed. */
export function isManualEvent(id: string): boolean {
	return id === '333fm';
}

export function usesInspection(id: string, inspectionSetting: boolean): boolean {
	return inspectionSetting && !isBld(id) && !isManualEvent(id);
}
