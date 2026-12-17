import { getFeatures } from '#lib/server/features.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	user: locals.user ? { id: locals.user.id, name: locals.user.name } : null,
	profile: locals.profile ?? null,
	features: getFeatures()
});
