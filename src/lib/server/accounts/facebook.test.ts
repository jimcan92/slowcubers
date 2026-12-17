import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseSignedRequest, signRequest } from './facebook.ts';

const SECRET = 'app-secret';
const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');

describe('parseSignedRequest', () => {
	it('accepts a valid request', () => {
		const signed = signRequest({ algorithm: 'HMAC-SHA256', user_id: '1234', issued_at: 1 }, SECRET);
		const r = parseSignedRequest(signed, SECRET);
		expect(r).toEqual({
			ok: true,
			payload: { algorithm: 'HMAC-SHA256', user_id: '1234', issued_at: 1 }
		});
	});

	it('accepts base64 padding', () => {
		const payload = b64(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: '1' }));
		const sig = createHmac('sha256', SECRET).update(payload).digest('base64url');
		expect(parseSignedRequest(`${sig}=.${payload}`, SECRET).ok).toBe(true);
	});

	it('rejects a wrong signature', () => {
		const signed = signRequest({ algorithm: 'HMAC-SHA256', user_id: '1234' }, 'other-secret');
		expect(parseSignedRequest(signed, SECRET)).toEqual({ ok: false, reason: 'bad_signature' });
		const [, payload] = signed.split('.');
		expect(parseSignedRequest(`${b64('short')}.${payload}`, SECRET)).toEqual({
			ok: false,
			reason: 'bad_signature'
		});
		expect(parseSignedRequest(signed, '')).toEqual({ ok: false, reason: 'bad_signature' });
	});

	it('rejects a wrong algorithm', () => {
		const signed = signRequest({ algorithm: 'HMAC-SHA1', user_id: '1234' }, SECRET);
		expect(parseSignedRequest(signed, SECRET)).toEqual({ ok: false, reason: 'bad_algorithm' });
		const none = signRequest({ user_id: '1234' }, SECRET);
		expect(parseSignedRequest(none, SECRET)).toEqual({ ok: false, reason: 'bad_algorithm' });
	});

	it.each(['', 'nodot', 'a.b.c', '.payload', 'sig.', 'sig!.payload'])(
		'rejects malformed %j',
		(s) => {
			expect(parseSignedRequest(s, SECRET)).toEqual({ ok: false, reason: 'malformed' });
		}
	);

	it('rejects a signed payload that is not usable JSON', () => {
		const sign = (payload: string) =>
			`${createHmac('sha256', SECRET).update(payload).digest('base64url')}.${payload}`;
		expect(parseSignedRequest(sign(b64('not json')), SECRET)).toEqual({
			ok: false,
			reason: 'malformed'
		});
		expect(
			parseSignedRequest(sign(b64(JSON.stringify({ algorithm: 'HMAC-SHA256' }))), SECRET)
		).toEqual({ ok: false, reason: 'malformed' });
		expect(
			parseSignedRequest(
				sign(b64(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: "1' or 1=1" }))),
				SECRET
			)
		).toEqual({ ok: false, reason: 'malformed' });
	});
});
