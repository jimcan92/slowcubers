import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Temporary (307): the practice leaderboards come here later.
export const load: PageServerLoad = ({ url }) =>
	redirect(307, '/leaderboards/official' + url.search);
