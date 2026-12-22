import { json } from '@sveltejs/kit';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import { pullQuery, pullSolves } from '#lib/server/solves.ts';
import type { RequestHandler } from './$types';

/** Pull own solves synced after a cursor, for other devices. */
export const GET: RequestHandler = async ({ request, url, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	const limit = rateLimit(`pull:${member.userId}`, 60, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = pullQuery.safeParse(Object.fromEntries(url.searchParams));
	if (!parsed.success) return json({ error: 'invalid_query' }, { status: 400 });
	const result = await pullSolves(member.db, member.userId, parsed.data);
	return json(result, { headers: { 'cache-control': 'private, no-store' } });
};
