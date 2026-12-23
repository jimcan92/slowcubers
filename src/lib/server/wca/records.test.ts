import { describe, expect, it } from 'vitest';
import { parseRecords } from './records.ts';

const body = (over: Record<string, unknown> = {}) => ({
	world_records: {
		'333': { single: 251, average: 351 },
		'333mbf': { single: 380350302 },
		magic: { single: 69, average: 76 }
	},
	continental_records: { _Asia: { '333': { single: 251, average: null } }, _Europe: {} },
	national_records: { Philippines: { '333': { single: 384 } }, Japan: {} },
	...over
});
const EVENTS = ['333', '333mbf'];

describe('parseRecords', () => {
	it('reads our events for the three scopes and ignores retired ones', () => {
		expect(parseRecords(body(), EVENTS)).toEqual([
			{ scope: 'world', eventId: '333', type: 'single', best: 251 },
			{ scope: 'world', eventId: '333', type: 'average', best: 351 },
			{ scope: 'world', eventId: '333mbf', type: 'single', best: 380350302 },
			{ scope: 'asia', eventId: '333', type: 'single', best: 251 },
			{ scope: 'ph', eventId: '333', type: 'single', best: 384 }
		]);
	});

	it.each([
		['no JSON object', null],
		['an error answer', { error: 'busy' }],
		['no Asia', body({ continental_records: {} })],
		['no Philippines', body({ national_records: { Japan: {} } })],
		['an empty Philippines', body({ national_records: { Philippines: {} } })],
		['a missing world event', body({ world_records: { '333': { single: 251 } } })],
		[
			'a value that is not a result',
			body({ world_records: { '333': { single: '2.51' }, '333mbf': { single: 1 } } })
		]
	])('rejects %s', (_name, value) => expect(() => parseRecords(value, EVENTS)).toThrow());
});
