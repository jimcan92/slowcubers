import { describe, expect, it } from 'vitest';
import { displayNameSchema, handleSchema } from './handle.ts';
import {
	containsBlockedWord,
	isReservedHandle,
	normalizeForWordlist
} from '../moderation/wordlist.ts';

describe('handleSchema', () => {
	it('lowercases and accepts 3-20 of a-z 0-9 _', () => {
		expect(handleSchema.parse('  Ana_Cubes ')).toBe('ana_cubes');
		expect(handleSchema.parse('abc')).toBe('abc');
		expect(handleSchema.parse('a'.repeat(20))).toBe('a'.repeat(20));
	});

	it.each(['ab', 'a'.repeat(21), 'with space', 'dash-ed', 'émile', 'ana.cubes', ''])(
		'rejects %j',
		(h) => {
			expect(handleSchema.safeParse(h).success).toBe(false);
		}
	);

	it('rejects reserved and blocked handles', () => {
		for (const h of ['admin', 'Admin', 'slowcubers', 'm0d', 'fuck_u', 'sh1t_cuber', 'xx_gago_xx']) {
			expect(handleSchema.safeParse(h).success, h).toBe(false);
		}
	});

	it('does not flag ordinary names', () => {
		for (const h of ['batangas_cuber', 'computation', 'grape_cubes', 'bilateral', 'rotating']) {
			expect(containsBlockedWord(h), h).toBe(false);
		}
		expect(handleSchema.safeParse('batangas_cuber').success).toBe(true);
	});
});

describe('wordlist', () => {
	it('normalises leetspeak and separators', () => {
		expect(normalizeForWordlist('Sh1T_ 4$$')).toBe('shitass');
		expect(containsBlockedWord('p u t a n g')).toBe(true);
		expect(isReservedHandle('r00t')).toBe(true);
		expect(isReservedHandle('rooted')).toBe(false);
	});
});

describe('displayNameSchema', () => {
	it('trims and collapses spaces', () => {
		expect(displayNameSchema.parse('  Ana   Cruz ')).toBe('Ana Cruz');
	});

	it.each(['A', 'x'.repeat(41), '<b>hi</b>', 'Gago Ako'])('rejects %j', (n) => {
		expect(displayNameSchema.safeParse(n).success).toBe(false);
	});
});
