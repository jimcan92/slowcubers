import { error, redirect } from '@sveltejs/kit';
import { usage } from '#lib/server/counts.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(303, '/login');
	if (locals.profile?.role !== 'admin') error(404, 'Not found');
	const db = await getDb();
	if (!db) error(404, 'Not found');
	return { usage: await usage(db) };
};
