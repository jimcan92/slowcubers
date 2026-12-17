import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { clientIp } from '#lib/server/audit.ts';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { listChildren, listRegions, placesQuery } from '#lib/server/places.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, request, getClientAddress }) => {
	const limit = rateLimit(`places:${clientIp(request, getClientAddress) ?? 'anon'}`, 120, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = placesQuery.safeParse(Object.fromEntries(url.searchParams));
	if (!parsed.success) return json({ error: 'invalid_query' }, { status: 400 });
	const db = await getDb();
	if (!db) return json({ error: 'accounts_disabled' }, { status: 503 });
	const places =
		'parent' in parsed.data ? await listChildren(db, parsed.data.parent) : await listRegions(db);
	return json(
		{ places },
		{ headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' } }
	);
};
