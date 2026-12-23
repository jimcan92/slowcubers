import { error } from '@sveltejs/kit';
import { friendsMember, friendView } from '#lib/server/friends.ts';
import { MemberBusy } from '#lib/server/member-turn.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const { db, me } = await friendsMember(locals, url);
	const friend = await friendView(
		db,
		me.userId,
		params.handle,
		url.searchParams.get('event')
	).catch((e) => {
		if (e instanceof MemberBusy) error(429, 'This is taking a while. Try again in a moment.');
		throw e;
	});
	if (!friend) error(404, 'Not found');
	return { friend };
};
