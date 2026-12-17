/** WCA event ids as cubing.js names them. */
export const EVENTS = [
	{ id: '333', label: '3x3' },
	{ id: '222', label: '2x2' },
	{ id: '444', label: '4x4' },
	{ id: '555', label: '5x5' },
	{ id: '666', label: '6x6' },
	{ id: '777', label: '7x7' },
	{ id: '333oh', label: '3x3 OH' },
	{ id: '333bf', label: '3x3 BLD' },
	{ id: 'pyram', label: 'Pyraminx' },
	{ id: 'skewb', label: 'Skewb' },
	{ id: 'minx', label: 'Megaminx' },
	{ id: 'sq1', label: 'Square-1' },
	{ id: 'clock', label: 'Clock' }
] as const;

export type EventId = (typeof EVENTS)[number]['id'];
