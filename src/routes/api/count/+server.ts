import { json } from '@sveltejs/kit';
import { clientIp } from '#lib/server/audit.ts';
import { addCounts, countBody } from '#lib/server/counts.ts';
import { getDb } from '#lib/server/db/index.ts';
import { parseJson, rateLimit, tooManyRequests } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

/** Adds to the daily totals. The address is only for the limit, in memory; keep it out of the rest. */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	// High enough for a school or a mobile network where many share one address.
	const limit = rateLimit(`count:${clientIp(request, getClientAddress) ?? 'anon'}`, 60, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = await parseJson(request, countBody);
	if (!parsed.ok) return parsed.response;
	const db = await getDb();
	if (!db) return json({ error: 'counts_disabled' }, { status: 503 });
	await addCounts(db, parsed.data.events);
	return new Response(null, { status: 204 });
};
