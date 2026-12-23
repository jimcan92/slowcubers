import { error, json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { testAuthEnabled } from '#lib/server/test-auth.ts';
import { runWcaRecords } from '#lib/server/wca/records.ts';
import { setRecordVideo } from '#lib/server/wca/videos.ts';
import type { RequestHandler } from './$types';

/** e2e only (TEST_AUTH=1 on PGlite): records from WCA_BASE_URL (the mock), and one video. */
export const POST: RequestHandler = async () => {
	if (!testAuthEnabled()) error(404, 'Not found');
	const db = await getDb();
	if (!db) error(404, 'Not found');
	const result = await runWcaRecords({ db });
	if (result.status === 'failed') return json(result, { status: 500 });
	const key = { scope: 'world', eventId: '333', type: 'single' } as const;
	await setRecordVideo(db, key, 'https://youtu.be/dQw4w9WgXcQ');
	return json(result);
};
