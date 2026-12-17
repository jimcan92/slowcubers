import { describe, expect, it } from 'vitest';
import { takeNotice } from './notices.ts';

describe('takeNotice', () => {
	it('returns the message and strips the parameter', () => {
		const n = takeNotice(new URL('https://x.test/?notice=under13&a=1'));
		expect(n?.message).toMatch(/13 or older/);
		expect(n?.clean.toString()).toBe('https://x.test/?a=1');
		expect(takeNotice(new URL('https://x.test/login?notice=signed_out_everywhere'))?.message).toBe(
			"You've been logged out on all devices."
		);
		expect(takeNotice(new URL('https://x.test/?notice=deleted'))?.message).toMatch(/7 days/);
	});

	it('ignores unknown notices, wrong pages and prototype keys', () => {
		expect(takeNotice(new URL('https://x.test/'))).toBeNull();
		expect(takeNotice(new URL('https://x.test/?notice=nope'))).toBeNull();
		expect(takeNotice(new URL('https://x.test/?notice=toString'))).toBeNull();
		expect(takeNotice(new URL('https://x.test/stats?notice=under13'))).toBeNull();
	});
});
