import { getDb } from '#lib/server/db/index.ts';
import { wcaAttribution } from '#lib/server/wca/format.ts';
import { myRanking, officialRanking, parseOfficialQuery } from '#lib/server/wca/official.ts';
import { recordsPage } from '#lib/server/wca/records.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
	const db = await getDb();
	if (!db) return { ranking: null, records: [], me: null, attribution: null };
	const ranking = await officialRanking(db, parseOfficialQuery(url.searchParams));
	// After the ranking, which replaces an unknown event.
	const { event, type } = ranking.query;
	const [records, me] = await Promise.all([
		recordsPage(db, { event, type }).then(({ events }) => events[0]?.[type] ?? []),
		locals.user ? myRanking(db, locals.user.id, ranking.query) : null
	]);
	// Private: the page also holds the visitor's own login state (root layout). Not kept: the rank
	// of a member must show as soon as they log in or link their WCA ID.
	setHeaders({ 'cache-control': 'private, no-cache' });
	return {
		ranking,
		records,
		me,
		attribution: ranking.exportDate ? wcaAttribution(ranking.exportDate) : null
	};
};
