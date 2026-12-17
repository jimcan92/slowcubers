import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { _rateLimitSize, _resetRateLimits, parseJson, rateLimit } from './http.ts';

describe('rateLimit', () => {
	beforeEach(() => _resetRateLimits());

	it('allows max hits per window then blocks', () => {
		const t = 1_000_000;
		for (let i = 0; i < 3; i++) expect(rateLimit('ip:a', 3, 60_000, t).ok).toBe(true);
		const blocked = rateLimit('ip:a', 3, 60_000, t + 1);
		expect(blocked.ok).toBe(false);
		expect(blocked.remaining).toBe(0);
		expect(blocked.resetAt).toBe(t + 60_000);
	});

	it('resets after the window', () => {
		const t = 2_000_000;
		rateLimit('k', 1, 1000, t);
		expect(rateLimit('k', 1, 1000, t + 10).ok).toBe(false);
		expect(rateLimit('k', 1, 1000, t + 1000).ok).toBe(true);
	});

	it('keeps keys separate', () => {
		const t = 3_000_000;
		expect(rateLimit('a', 1, 1000, t).ok).toBe(true);
		expect(rateLimit('b', 1, 1000, t).ok).toBe(true);
		expect(rateLimit('a', 1, 1000, t).ok).toBe(false);
	});

	it('stays bounded at 10k keys', () => {
		const t = 4_000_000;
		for (let i = 0; i < 10_050; i++) rateLimit(`k${i}`, 5, 60_000, t);
		expect(_rateLimitSize()).toBeLessThanOrEqual(10_000);
	});
});

describe('parseJson', () => {
	const schema = z.object({ name: z.string().min(1), n: z.number().int() });
	const req = (body: string) =>
		new Request('http://x/', {
			method: 'POST',
			body,
			headers: { 'content-type': 'application/json' }
		});

	it('returns data for a valid body', async () => {
		const r = await parseJson(req('{"name":"a","n":1}'), schema);
		expect(r).toEqual({ ok: true, data: { name: 'a', n: 1 } });
	});

	it('returns 400 with field errors', async () => {
		const r = await parseJson(req('{"name":"","n":1.5}'), schema);
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(r.response.status).toBe(400);
		const body = await r.response.json();
		expect(body.error).toBe('invalid_body');
		expect(Object.keys(body.fields).sort()).toEqual(['n', 'name']);
	});

	it('returns 400 for malformed JSON', async () => {
		const r = await parseJson(req('{nope'), schema);
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.response.status).toBe(400);
	});
});
