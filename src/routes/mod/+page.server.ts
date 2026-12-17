import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.user) redirect(303, '/login');
	if (locals.profile?.role !== 'mod' && locals.profile?.role !== 'admin') error(404, 'Not found');
};
