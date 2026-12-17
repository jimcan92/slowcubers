import { json } from '@sveltejs/kit';
import type { z } from 'zod';

export type ParseResult<T> = { ok: true; data: T } | { ok: false; response: Response };

/** Parse a JSON body with a Zod schema; on failure returns a 400 response with field errors. */
export async function parseJson<S extends z.ZodType>(
	request: Request,
	schema: S
): Promise<ParseResult<z.infer<S>>> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return { ok: false, response: json({ error: 'invalid_json' }, { status: 400 }) };
	}
	const parsed = schema.safeParse(body);
	if (!parsed.success) {
		const fields: Record<string, string[]> = {};
		for (const issue of parsed.error.issues) {
			const key = issue.path.join('.') || '_';
			(fields[key] ??= []).push(issue.message);
		}
		return { ok: false, response: json({ error: 'invalid_body', fields }, { status: 400 }) };
	}
	return { ok: true, data: parsed.data };
}

export interface RateLimitResult {
	ok: boolean;
	remaining: number;
	resetAt: number;
}

const MAX_KEYS = 10_000;
const buckets = new Map<string, { count: number; resetAt: number }>();
let lastSweep = 0;

function sweep(now: number) {
	if (now - lastSweep < 30_000 && buckets.size < MAX_KEYS) return;
	lastSweep = now;
	for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
	// Still full: drop the oldest entries (Map keeps insertion order).
	while (buckets.size >= MAX_KEYS) {
		const oldest = buckets.keys().next().value;
		if (oldest === undefined) break;
		buckets.delete(oldest);
	}
}

/** Fixed-window in-memory rate limit. One process only; fine for a single node. */
export function rateLimit(
	key: string,
	max: number,
	windowMs: number,
	now = Date.now()
): RateLimitResult {
	sweep(now);
	let b = buckets.get(key);
	if (!b || b.resetAt <= now) {
		b = { count: 0, resetAt: now + windowMs };
		buckets.delete(key);
		buckets.set(key, b);
	}
	b.count++;
	return { ok: b.count <= max, remaining: Math.max(0, max - b.count), resetAt: b.resetAt };
}

export function tooManyRequests(r: RateLimitResult, now = Date.now()): Response {
	const retry = Math.max(1, Math.ceil((r.resetAt - now) / 1000));
	return json(
		{ error: 'rate_limited' },
		{ status: 429, headers: { 'retry-after': String(retry) } }
	);
}

/** Test helper. */
export function _resetRateLimits() {
	buckets.clear();
	lastSweep = 0;
}

export const _rateLimitSize = () => buckets.size;
