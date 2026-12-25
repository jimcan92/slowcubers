import { expect, it } from 'vitest';
import { initials } from './initials.ts';

it.each([
	['Ana', 'A'],
	['ana  reyes cruz ', 'AC'],
	['ñino', 'Ñ'],
	['  ', '?']
])('%j has %s', (name, letters) => {
	expect(initials(name)).toBe(letters);
});
