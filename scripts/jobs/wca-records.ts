// Update the current world, Asian and Philippine records from the WCA records API.
// Usage: DATABASE_URL=... tsx scripts/jobs/wca-records.ts [--force]
// --force accepts an answer without some of the stored records and removes those.
// Optional env: WCA_BASE_URL (mock in tests).
import { createDb } from '../../src/lib/server/db/client.ts';
import { runWcaRecords } from '../../src/lib/server/wca/records.ts';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}
const handle = await createDb(url);
const result = await runWcaRecords({
	db: handle.db,
	force: process.argv.includes('--force'),
	log: (msg) => console.log(msg)
}).finally(() => handle.close());
if (result.status === 'failed') process.exit(1);
