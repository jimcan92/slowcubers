import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { error, json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db/index.ts';
import { testAuthEnabled } from '#lib/server/test-auth.ts';
import { runWcaImport } from '#lib/server/wca/import.ts';
import type { RequestHandler } from './$types';

/** e2e only (TEST_AUTH=1 on PGlite): runs the WCA import against WCA_BASE_URL (the mock). */
export const POST: RequestHandler = async () => {
	if (!testAuthEnabled()) error(404, 'Not found');
	const db = await getDb();
	if (!db) error(404, 'Not found');
	const workDir = await mkdtemp(join(tmpdir(), 'wca-import-e2e-'));
	const result = await runWcaImport({ db, workDir, force: true });
	return json(result, { status: result.status === 'failed' ? 500 : 200 });
};
