import { friendsBoard, friendsMember, parseBoardQuery } from '#lib/server/friends.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) return { board: null };
	const { db, me } = await friendsMember(locals, url);
	return { board: await friendsBoard(db, me.userId, parseBoardQuery(url.searchParams)) };
};
