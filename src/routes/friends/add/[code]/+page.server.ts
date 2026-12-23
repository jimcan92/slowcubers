import { error, fail } from '@sveltejs/kit';
import { clientIp } from '#lib/server/audit.ts';
import { friendsMember, linkOwner, requestFriend } from '#lib/server/friends.ts';
import { allowRequest } from '#lib/server/friend-limits.ts';
import type { Actions, PageServerLoad } from './$types';

const DEAD = 'This friend link does not work anymore. Ask for a new one.';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const { db, me } = await friendsMember(locals, url);
	const owner = await linkOwner(db, params.code);
	if (!owner) error(404, DEAD);
	const { userId, handle, displayName } = owner;
	return { owner: { handle, displayName }, self: userId === me.userId };
};

export const actions: Actions = {
	default: async ({ params, locals, url, request, getClientAddress }) => {
		const { db, me } = await friendsMember(locals, url);
		const owner = await linkOwner(db, params.code);
		if (!owner) error(404, DEAD);
		const tooMany = allowRequest(me.userId);
		if (tooMany) return fail(429, { error: tooMany });
		const result = await requestFriend(
			db,
			me,
			{ code: params.code },
			{ ip: clientIp(request, getClientAddress) }
		);
		if (!result.ok) return fail(result.status, { error: result.error });
		return { message: result.message };
	}
};
