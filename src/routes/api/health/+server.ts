import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { env } from '#lib/server/env.ts';
import { getDb } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

const TIMEOUT_MS = 2000;

async function dbStatus(): Promise<'up' | 'down' | 'off'> {
	if (!env.DATABASE_URL) return 'off';
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const timeout = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
		});
		const check = (async () => {
			const db = await getDb();
			if (!db) throw new Error('no db');
			await db.execute(sql`select 1`);
		})();
		await Promise.race([check, timeout]);
		return 'up';
	} catch {
		return 'down';
	} finally {
		clearTimeout(timer);
	}
}

export const GET: RequestHandler = async () => {
	const db = await dbStatus();
	const rss_mb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
	return json({ ok: true, db, rss_mb }, { headers: { 'cache-control': 'no-store' } });
};
