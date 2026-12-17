// Apply drizzle/ migrations to DATABASE_URL.  Usage: DATABASE_URL=... pnpm db:migrate
import { createDb, migrateDb } from '../src/lib/server/db/client.ts';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set');
	process.exit(1);
}

const handle = await createDb(url);
try {
	await migrateDb(handle);
	console.log(`migrations applied (${handle.kind})`);
} finally {
	await handle.close();
}
