import { getDb } from '#lib/server/db/index.ts';
import { wcaAttribution } from '#lib/server/wca/format.ts';
import { recordsPage } from '#lib/server/wca/records.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders }) => {
	const db = await getDb();
	if (!db) return { events: [], attribution: null };
	const { events, asOf } = await recordsPage(db);
	// Private: the page also holds the visitor's own login state (root layout).
	setHeaders({ 'cache-control': 'private, max-age=300' });
	return { events, attribution: asOf ? wcaAttribution(asOf) : null };
};
