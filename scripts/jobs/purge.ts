// Hard-delete accounts past their 7-day restore window and expired listings older than 90 days;
// trim sessions, hashed IPs and the audit log to the retention periods on /privacy.
// Usage: DATABASE_URL=... tsx scripts/jobs/purge.ts
import { unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createDb } from '../../src/lib/server/db/client.ts';
import { purge } from '../../src/lib/server/accounts/deletion.ts';

export { purge };

/** Local photo storage only; the Supabase storage adapter (P5) removes its own objects. */
async function removeLocalPhotos(paths: string[]) {
	const root = resolve(process.env.UPLOADS_DIR || 'data/uploads');
	for (const p of paths) {
		const file = resolve(root, p);
		if (!file.startsWith(root + '/')) continue;
		await unlink(file).catch(() => {});
	}
}

async function main() {
	const url = process.env.DATABASE_URL;
	if (!url) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}
	const handle = await createDb(url);
	try {
		const result = await purge(handle.db);
		if ((process.env.PHOTO_STORAGE ?? 'local') === 'local')
			await removeLocalPhotos(result.photoPaths);
		console.log(
			`purge: ${result.users.length} accounts, ${result.expiredListings} expired listings, ` +
				`${result.photoPaths.length} photos, ${result.expiredSessions} expired sessions, ` +
				`${result.clearedSessions} session IPs cleared, ` +
				`${result.clearedAuditIps} audit IPs cleared, ${result.deletedAuditRows} old audit rows`
		);
		for (const failure of result.failures) console.error(`purge: ${failure}`);
		if (result.failures.length) process.exitCode = 1;
	} finally {
		await handle.close();
	}
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
