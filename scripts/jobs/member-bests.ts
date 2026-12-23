// Fill member_bests from the solves already stored. Run once after migration 0008 and the restart;
// running it again is harmless.  Usage: DATABASE_URL=... tsx scripts/jobs/member-bests.ts
import { createDb } from '../../src/lib/server/db/client.ts';
import { backfillBests } from '../../src/lib/server/bests.ts';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}
const handle = await createDb(url);
try {
	const { members, events } = await backfillBests(handle.db, (msg) => console.log(msg));
	console.log(`member-bests: ${events} events of ${members} members`);
} finally {
	await handle.close();
}
