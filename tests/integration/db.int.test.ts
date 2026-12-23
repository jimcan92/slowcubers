import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDb, migrateDb, type DbHandle } from '../../src/lib/server/db/client.ts';
import { schema } from '../../src/lib/server/db/index.ts';

const TABLES = [
	'user',
	'session',
	'account',
	'verification',
	'profiles',
	'places',
	'schools',
	'events',
	'scramble_pool',
	'practice_sessions',
	'solves',
	'solve_deletions',
	'personal_bests',
	'member_bests',
	'friendships',
	'friend_requests_sent',
	'blocks',
	'friend_settings',
	'proofs',
	'wca_links',
	'wca_persons',
	'wca_ranks',
	'wca_records',
	'wca_record_videos',
	'daily_counts',
	'listings',
	'listing_photos',
	'transactions',
	'seller_ratings',
	'reports',
	'mod_actions',
	'appeals',
	'consents',
	'data_requests',
	'audit_log'
];

let h: DbHandle;

async function addUser(id: string) {
	await h.db.insert(schema.user).values({ id, name: id, email: `${id}@test.invalid` });
}

beforeAll(async () => {
	h = await createDb('pglite:memory');
	await migrateDb(h);
	await addUser('u1');
	await addUser('u2');
});

afterAll(async () => {
	await h?.close();
});

describe('migrations', () => {
	it('create every table', async () => {
		const rows = await h.db.execute<{ tablename: string }>(
			sql`select tablename from pg_tables where schemaname = 'public'`
		);
		const names = rowsOf(rows).map((r) => r.tablename);
		for (const t of TABLES) expect(names).toContain(t);
	});

	it('enable RLS on every public table', async () => {
		const rows = await h.db.execute<{ relname: string }>(
			sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
				where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`
		);
		expect(rowsOf(rows)).toEqual([]);
	});

	it('seed the 17 WCA events', async () => {
		const events = await h.db.select().from(schema.events);
		expect(events).toHaveLength(17);
		const byId = Object.fromEntries(events.map((e) => [e.id, e]));
		expect(byId['333bf'].hasInspection).toBe(false);
		expect(byId['333fm'].timed).toBe(false);
		expect(byId['333fm'].ranked).toBe(false);
		expect(byId['333mbf'].ranked).toBe(false);
		expect(byId['333'].ranked && byId['333'].hasInspection).toBe(true);
	});

	it('are idempotent', async () => {
		await migrateDb(h);
		expect(await h.db.select().from(schema.events)).toHaveLength(17);
	});
});

describe('constraints', () => {
	const solve = (clientId: string) => ({
		userId: 'u1',
		eventId: '333',
		timeMs: 12345,
		scramble: "R U R' U'",
		clientId
	});

	it('dedupe solves by (user_id, client_id)', async () => {
		await h.db.insert(schema.solves).values(solve('c1'));
		await expect(h.db.insert(schema.solves).values(solve('c1'))).rejects.toThrow();
		await h.db.insert(schema.solves).values({ ...solve('c1'), userId: 'u2' });
	});

	it('allow one active link per WCA id and per user', async () => {
		const link = { wcaId: '2019DELA01', wcaUserId: 1 };
		await h.db.insert(schema.wcaLinks).values({ ...link, userId: 'u1' });
		await expect(
			h.db.insert(schema.wcaLinks).values({ ...link, userId: 'u2', wcaUserId: 2 })
		).rejects.toThrow();
		await expect(
			h.db.insert(schema.wcaLinks).values({ userId: 'u1', wcaId: '2020ABCD01', wcaUserId: 3 })
		).rejects.toThrow();
		// Unlinked history rows do not block.
		await h.db.insert(schema.wcaLinks).values({ ...link, userId: 'u2', status: 'unlinked' });
	});

	it('keep one friendship row per pair, in the order JavaScript gives the ids', async () => {
		// Better Auth ids mix cases, where most database collations differ from JavaScript.
		await addUser('Zed');
		await addUser('abe');
		const row = { requester: 'abe' };
		await h.db.insert(schema.friendships).values({ ...row, userA: 'Zed', userB: 'abe' });
		await expect(
			h.db.insert(schema.friendships).values({ ...row, userA: 'abe', userB: 'Zed' })
		).rejects.toThrow();
		await expect(
			h.db.insert(schema.friendships).values({ requester: 'abe', userA: 'u1', userB: 'u2' })
		).rejects.toThrow();
	});

	it('enforce lowercase unique handles', async () => {
		const p = { displayName: 'A', ageBracket: '18_plus' as const };
		await h.db.insert(schema.profiles).values({ ...p, userId: 'u1', handle: 'cuber_one' });
		await expect(
			h.db.insert(schema.profiles).values({ ...p, userId: 'u2', handle: 'cuber_one' })
		).rejects.toThrow();
		await expect(
			h.db.insert(schema.profiles).values({ ...p, userId: 'u2', handle: 'Cuber' })
		).rejects.toThrow();
	});
});

function rowsOf<T>(result: unknown): T[] {
	return Array.isArray(result) ? (result as T[]) : ((result as { rows: T[] }).rows ?? []);
}
