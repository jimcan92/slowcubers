import { error } from '@sveltejs/kit';
import { schema } from '#lib/server/db/index.ts';
import { confirmationCode } from '#lib/server/accounts/deletion.ts';
import { exportJsonStream } from '#lib/server/accounts/export.ts';
import { rateLimit, tooManyRequests } from '#lib/server/http.ts';
import { requireMember } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	const member = await requireMember(locals);
	if (!member.ok) error(member.response.status, 'Log in to download your data.');
	const limit = rateLimit(`export:${member.userId}`, 10, 60 * 60 * 1000);
	if (!limit.ok) return tooManyRequests(limit);
	const now = new Date();
	await member.db.insert(schema.dataRequests).values({
		userId: member.userId,
		kind: 'export',
		confirmationCode: confirmationCode(),
		status: 'done',
		doneAt: now
	});
	const day = now.toISOString().slice(0, 10);
	return new Response(exportJsonStream(member.db, member.userId, now), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'content-disposition': `attachment; filename="slowcubers-${member.profile.handle}-${day}.json"`,
			'cache-control': 'private, no-store'
		}
	});
};
