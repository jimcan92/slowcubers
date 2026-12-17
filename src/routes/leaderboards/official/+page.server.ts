import { getDb } from '#lib/server/db/index.ts';
import { wcaAttribution } from '#lib/server/wca/format.ts';
import { officialRanking, parseOfficialQuery } from '#lib/server/wca/official.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const db = await getDb();
	if (!db) return { ranking: null, attribution: null };
	const ranking = await officialRanking(db, parseOfficialQuery(url.searchParams));
	setHeaders({ 'cache-control': 'public, max-age=300' });
	return {
		ranking,
		attribution: ranking.exportDate ? wcaAttribution(ranking.exportDate) : null
	};
};
