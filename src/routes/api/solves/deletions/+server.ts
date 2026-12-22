import { json } from '@sveltejs/kit';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import { pullDeletions, pullQuery } from '#lib/server/solves.ts';
import type { RequestHandler } from './$types';

/** Pull ids of own solves deleted after a cursor, so other devices remove them too. */
export const GET: RequestHandler = async ({ request, url, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	const limit = rateLimit(`pull-deletions:${member.userId}`, 60, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = pullQuery.safeParse(Object.fromEntries(url.searchParams));
	if (!parsed.success) return json({ error: 'invalid_query' }, { status: 400 });
	const result = await pullDeletions(member.db, member.userId, parsed.data);
	return json(result, { headers: { 'cache-control': 'private, no-store' } });
};
