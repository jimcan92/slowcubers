import { getDb } from '#lib/server/db/index.ts';
import { wcaAttribution } from '#lib/server/wca/format.ts';
import { officialRanking, parseOfficialQuery } from '#lib/server/wca/official.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const db = await getDb();
	if (!db) return { ranking: null, attribution: null };
	const ranking = await officialRanking(db, parseOfficialQuery(url.searchParams));
	// Private: the page also holds the visitor's own login state (root layout).
	setHeaders({ 'cache-control': 'private, max-age=300' });
	return {
		ranking,
		attribution: ranking.exportDate ? wcaAttribution(ranking.exportDate) : null
	};
};
