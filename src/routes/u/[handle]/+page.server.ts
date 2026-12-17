import { error } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { loadPublicProfile } from '#lib/server/accounts/profile.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	const db = await getDb();
	if (!db) return { profile: null };
	if (!/^[A-Za-z0-9_]{3,20}$/.test(params.handle)) error(404, 'Not found');
	const profile = await loadPublicProfile(db, params.handle);
	if (!profile) error(404, 'Not found');
	setHeaders({ 'cache-control': 'private, max-age=0' });
	return { profile };
};
