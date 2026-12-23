import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createDb, migrateDb } from '../../src/lib/server/db/client.ts';
import * as schema from '../../src/lib/server/db/schema.ts';

// In their own process with the tsx of the timers: vitest knows SvelteKit's `$app` modules, so an
// import of one goes unnoticed here and stops the job on the server.

const root = resolve(import.meta.dirname, '../..');
const jobs = readdirSync(`${root}/scripts/jobs`)
	.filter((f) => f.endsWith('.ts'))
	.map((f) => [`scripts/jobs/${f}`]);

function runScript(script: string, args: string[] = [], extra: Record<string, string> = {}) {
	const env = { PATH: process.env.PATH, HOME: process.env.HOME, ...extra };
	return new Promise<{ code: unknown; stderr: string }>((done) =>
		execFile(
			process.execPath,
			[`${root}/node_modules/tsx/dist/cli.mjs`, `${root}/${script}`, ...args],
			{ cwd: root, env },
			(err, _, stderr) => done({ code: err?.code ?? 0, stderr })
		)
	);
}

it.each([...jobs, ['scripts/record-video.ts', 'remove', '333', 'single']])(
	'%s loads outside SvelteKit',
	async (script, ...args) => {
		// Every script looks for its database after all imports, and stops without one.
		expect(await runScript(script, args)).toEqual({ code: 1, stderr: 'DATABASE_URL is not set\n' });
	}
);

it('the purge erases accounts also when requests cannot expire, and reports the failure', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'slowcubers-purge-'));
	const DATABASE_URL = `pglite:${dir}/db`;
	const open = () => createDb(DATABASE_URL);
	try {
		let h = await open();
		await migrateDb(h);
		await h.db.insert(schema.user).values({ id: 'u', name: 'u', email: 'u@test.invalid' });
		await h.db.insert(schema.profiles).values({
			userId: 'u',
			handle: 'gone',
			displayName: 'Gone',
			ageBracket: '18_plus',
			status: 'deleted',
			purgeAfter: new Date(0)
		});
		await h.db.execute(sql`alter table friend_requests_sent rename to away`);
		await h.close();

		const env = { DATABASE_URL, UPLOADS_DIR: `${dir}/uploads` };
		const out = await runScript('scripts/jobs/purge.ts', [], env);
		expect(out.stderr).toBe(
			'purge: friend requests did not expire: relation "friend_requests_sent" does not exist\n'
		);
		expect(out.code).toBe(1);
		h = await open();
		expect(await h.db.$count(schema.user)).toBe(0);
		await h.db.execute(sql`alter table away rename to friend_requests_sent`);
		await h.close();
		expect(await runScript('scripts/jobs/purge.ts', [], env)).toEqual({ code: 0, stderr: '' });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

it('finds the jobs', () => expect(jobs.flat()).toContain('scripts/jobs/purge.ts'));
