// Import Philippine persons and ranks from the WCA public results export (TSV, v2.0.2).
// Usage: DATABASE_URL=... tsx scripts/jobs/wca-import.ts [--force]
// Optional env: WCA_BASE_URL (mock in tests), WCA_WORK_DIR (default ~/.cache/slowcubers/wca).
import { createDb } from '../../src/lib/server/db/client.ts';
import { runWcaImport } from '../../src/lib/server/wca/import.ts';

export { runWcaImport };

async function main() {
	const url = process.env.DATABASE_URL;
	if (!url) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}
	const handle = await createDb(url);
	const result = await runWcaImport({
		db: handle.db,
		force: process.argv.includes('--force'),
		workDir: process.env.WCA_WORK_DIR || undefined,
		log: (msg) => console.log(msg)
	}).finally(() => handle.close());
	if (result.status === 'failed') process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
