import { describe, expect, it } from 'vitest';
import { EVENTS, tnoodleKey } from './events.ts';

// Puzzle keys in the tnoodle-rs registry (@jimcan92/tnoodle-rs) (`puzzles()`), plus nothing else.
const TNOODLE_KEYS = new Set([
	'222',
	'333',
	'444',
	'444fast',
	'555',
	'666',
	'777',
	'333ni',
	'444ni',
	'555ni',
	'333fm',
	'pyram',
	'sq1',
	'minx',
	'clock',
	'skewb',
	'fto'
]);

describe('tnoodleKey', () => {
	it('maps variant events to the puzzle that scrambles them', () => {
		expect(tnoodleKey('333oh')).toBe('333');
		expect(tnoodleKey('333bf')).toBe('333ni');
		expect(tnoodleKey('444bf')).toBe('444ni');
		expect(tnoodleKey('555bf')).toBe('555ni');
		expect(tnoodleKey('333mbf')).toBe('333ni');
		expect(tnoodleKey('333fm')).toBe('333fm');
	});

	it('keeps the WCA id for every other event', () => {
		for (const id of [
			'222',
			'333',
			'444',
			'555',
			'666',
			'777',
			'pyram',
			'skewb',
			'minx',
			'sq1',
			'clock'
		])
			expect(tnoodleKey(id)).toBe(id);
	});

	it('falls back to 3x3 for unknown ids', () => {
		expect(tnoodleKey('nope')).toBe('333');
	});

	it('only uses keys tnoodle-rs knows', () => {
		for (const e of EVENTS) expect(TNOODLE_KEYS.has(e.tnoodle), e.id).toBe(true);
	});
});
