import { json } from '@sveltejs/kit';
import { countReceived } from '#lib/server/friends.ts';
import { requireMember } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

/**
 * The number on "Me" and "More". Not part of the layout data: the service worker keeps a copy of
 * that, and every page would wait for the count.
 */
export const GET: RequestHandler = async ({ request, locals }) => {
	const member = await requireMember(locals, request);
	if (!member.ok) return member.response;
	return json(
		{ count: await countReceived(member.db, member.userId) },
		{ headers: { 'cache-control': 'private, no-store' } }
	);
};
