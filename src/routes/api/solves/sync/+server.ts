import { json } from '@sveltejs/kit';
import { parseJson, rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import { syncBody, syncSolves } from '#lib/server/solves.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	const limit = rateLimit(`sync:${member.userId}`, 30, 60_000);
	if (!limit.ok) return tooManyRequests(limit);
	const parsed = await parseJson(request, syncBody);
	if (!parsed.ok) return parsed.response;
	const result = await syncSolves(member.db, member.userId, parsed.data.solves);
	if (!result.ok) {
		const headers: Record<string, string> =
			result.status === 429 ? { 'retry-after': result.error === 'hourly_limit' ? '600' : '5' } : {};
		return json(
			{ error: result.error, ...(result.fields ? { fields: result.fields } : {}) },
			{ status: result.status, headers }
		);
	}
	return json({ accepted: result.accepted, duplicates: result.duplicates });
};
