import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getDb, resetDb } from '../../src/lib/server/db/index.ts';

beforeAll(() => vi.stubEnv('DATABASE_URL', 'pglite:memory'));
afterAll(async () => {
	await resetDb();
	vi.unstubAllEnvs();
});

it('closes the database when the server shuts down, so the process can exit', async () => {
	const client = (await getDb())!.$client as PGlite;
	expect(client.closed).toBe(false);
	process.emit('sveltekit:shutdown' as never);
	await vi.waitFor(() => expect(client.closed).toBe(true));
});
