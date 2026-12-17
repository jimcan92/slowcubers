/** WCA event ids as cubing.js names them. */
export const EVENTS = [
	{ id: '333', label: '3x3', puzzle: '3x3x3' },
	{ id: '222', label: '2x2', puzzle: '2x2x2' },
	{ id: '444', label: '4x4', puzzle: '4x4x4' },
	{ id: '555', label: '5x5', puzzle: '5x5x5' },
	{ id: '666', label: '6x6', puzzle: '6x6x6' },
	{ id: '777', label: '7x7', puzzle: '7x7x7' },
	{ id: '333oh', label: '3x3 OH', puzzle: '3x3x3' },
	{ id: '333bf', label: '3x3 BLD', puzzle: '3x3x3' },
	{ id: '333fm', label: '3x3 FMC', puzzle: '3x3x3' },
	{ id: 'pyram', label: 'Pyraminx', puzzle: 'pyraminx' },
	{ id: 'skewb', label: 'Skewb', puzzle: 'skewb' },
	{ id: 'minx', label: 'Megaminx', puzzle: 'megaminx' },
	{ id: 'sq1', label: 'Square-1', puzzle: 'square1' },
	{ id: 'clock', label: 'Clock', puzzle: 'clock' },
	{ id: '444bf', label: '4x4 BLD', puzzle: '4x4x4' },
	{ id: '555bf', label: '5x5 BLD', puzzle: '5x5x5' },
	{ id: '333mbf', label: '3x3 Multi-BLD', puzzle: '3x3x3' }
] as const;

export type EventId = (typeof EVENTS)[number]['id'];

const BLD = new Set<string>(['333bf', '444bf', '555bf', '333mbf']);

export function isEventId(id: string): id is EventId {
	return EVENTS.some((e) => e.id === id);
}

export function eventLabel(id: string): string {
	return EVENTS.find((e) => e.id === id)?.label ?? id;
}

export function puzzleOf(id: string): string {
	return EVENTS.find((e) => e.id === id)?.puzzle ?? '3x3x3';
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
