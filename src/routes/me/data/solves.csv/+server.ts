import { error } from '@sveltejs/kit';
import { solvesCsvStream } from '#lib/server/accounts/export.ts';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	const member = await requireMember(locals);
	if (!member.ok) error(member.response.status, 'Log in to download your solves.');
	const limit = rateLimit(`export:${member.userId}`, 10, 60 * 60 * 1000);
	if (!limit.ok) return tooManyRequests(limit);
	const day = new Date().toISOString().slice(0, 10);
	return new Response(solvesCsvStream(member.db, member.userId), {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="slowcubers-${member.profile.handle}-solves-${day}.csv"`,
			'cache-control': 'private, no-store'
		}
	});
};
