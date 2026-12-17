import { env } from '../env.ts';
import * as schema from './schema.ts';
import { createDb, migrateDb, type Db, type DbHandle } from './client.ts';

export { schema };
export { createDb, migrateDb, isPgliteUrl, type Db, type DbHandle } from './client.ts';

let current: { url: string; promise: Promise<DbHandle> } | null = null;

/** The app database from `DATABASE_URL`, or `null` when unset (timer-only mode). */
export async function getDb(): Promise<Db | null> {
	const url = env.DATABASE_URL;
	if (!url) return null;
	if (!current || current.url !== url) {
		const promise = createDb(url).then(async (handle) => {
			if (handle.kind === 'pglite') await migrateDb(handle);
			return handle;
		});
		current = { url, promise };
		promise.catch(() => {
			if (current?.promise === promise) current = null;
		});
	}
	return (await current.promise).db;
}

/** Test helper: drop the memoized database so the next getDb() opens a fresh one. */
export async function resetDb(): Promise<void> {
	const prev = current;
	current = null;
	if (prev) await (await prev.promise.catch(() => null))?.close();
}
