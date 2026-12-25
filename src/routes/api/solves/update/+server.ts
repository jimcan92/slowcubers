import { json } from '@sveltejs/kit';
import { parseJson, rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import { updateBody, updateSolves } from '#lib/server/solves.ts';
import type { RequestHandler } from './$types';

/** Edit own solves in place: result, session and comment. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	const limit = rateLimit(`solves-update:${member.userId}`, 60, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = await parseJson(request, updateBody);
	if (!parsed.ok) return parsed.response;
	const result = await updateSolves(member.db, member.userId, parsed.data.solves);
	if (!result.ok) {
		return json(
			{ error: result.error },
			{ status: result.status, headers: { 'retry-after': '5' } }
		);
	}
	return json({ updated: result.updated });
};
