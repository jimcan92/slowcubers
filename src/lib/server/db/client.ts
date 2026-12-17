import { resolve } from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema> & {
	$client: unknown;
};

export interface DbHandle {
	db: Db;
	kind: 'pglite' | 'postgres';
	close: () => Promise<void>;
}

export const migrationsFolder = () =>
	process.env.MIGRATIONS_DIR || resolve(process.cwd(), 'drizzle');

export function isPgliteUrl(url: string | undefined): boolean {
	return !!url && url.startsWith('pglite:');
}

/**
 * Opens a database by URL:
 * `pglite:memory` (in-memory), `pglite:<dir>` (file), or `postgres://` / `postgresql://`.
 * PGlite and postgres.js are imported lazily so production never loads PGlite.
 */
export async function createDb(url: string): Promise<DbHandle> {
	if (isPgliteUrl(url)) {
		const target = url.slice('pglite:'.length);
		const { PGlite } = await import('@electric-sql/pglite');
		const { drizzle } = await import('drizzle-orm/pglite');
		const client = target === 'memory' || target === '' ? new PGlite() : new PGlite(target);
		const db = drizzle(client, { schema }) as unknown as Db;
		return { db, kind: 'pglite', close: () => client.close() };
	}
	if (/^postgres(ql)?:\/\//.test(url)) {
		const { default: postgres } = await import('postgres');
		const { drizzle } = await import('drizzle-orm/postgres-js');
		const client = postgres(url, { prepare: false, max: 5 });
		const db = drizzle(client, { schema }) as unknown as Db;
		return { db, kind: 'postgres', close: () => client.end({ timeout: 5 }) };
	}
	throw new Error('DATABASE_URL must start with pglite:, postgres:// or postgresql://');
}

export async function migrateDb(handle: DbHandle, folder = migrationsFolder()): Promise<void> {
	if (handle.kind === 'pglite') {
		const { migrate } = await import('drizzle-orm/pglite/migrator');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await migrate(handle.db as any, { migrationsFolder: folder });
	} else {
		const { migrate } = await import('drizzle-orm/postgres-js/migrator');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		await migrate(handle.db as any, { migrationsFolder: folder });
	}
}
