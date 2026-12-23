import { json } from '@sveltejs/kit';
import { parseJson, rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import { deleteBody, deleteSolves } from '#lib/server/solves.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	const limit = rateLimit(`solves-delete:${member.userId}`, 30, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = await parseJson(request, deleteBody);
	if (!parsed.ok) return parsed.response;
	const result = await deleteSolves(member.db, member.userId, parsed.data.clientIds);
	if (!result.ok) {
		return json(
			{ error: result.error },
			{ status: result.status, headers: { 'retry-after': '5' } }
		);
	}
	return json({ deleted: result.deleted });
};
