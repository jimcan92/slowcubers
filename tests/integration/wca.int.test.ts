import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { loadPublicProfile } from '../../src/lib/server/accounts/profile.ts';
import { JOB_NAME, recordRun, runWcaImport } from '../../src/lib/server/wca/import.ts';
import {
	claimWcaId,
	disputeTarget,
	fileWcaDispute,
	resolveWcaDispute
} from '../../src/lib/server/wca/links.ts';
import { officialRanking } from '../../src/lib/server/wca/official.ts';
import { GET as claimGET } from '../../src/routes/me/wca/claim/+server.ts';
import { GET as callbackGET } from '../../src/routes/me/wca/callback/+server.ts';
import { actions as wcaActions, load as wcaLoad } from '../../src/routes/me/wca/+page.server.ts';
import { load as officialLoad } from '../../src/routes/leaderboards/official/+page.server.ts';
import {
	buildFixtureZip,
	FIXTURE_DIR,
	MOCK_CLIENT_ID,
	MOCK_CLIENT_SECRET,
	MOCK_EXPORT_DATE,
	mockWcaUserId,
	startWcaMock,
	type WcaMock
} from '../mocks/wca-mock.ts';
import { countWhere, formRequest, freshDb, localsFor, login, restoreEnv, run } from './helpers.ts';

let db: Db;
let mock: WcaMock;
let fixtureZip: string;

beforeAll(async () => {
	fixtureZip = buildFixtureZip();
	mock = await startWcaMock({ zipPath: fixtureZip });
});

afterAll(async () => {
	await mock.close();
	await restoreEnv();
});

beforeEach(async () => {
	mock.setExport(MOCK_EXPORT_DATE, fixtureZip);
	db = await freshDb({
		WCA_BASE_URL: mock.url,
		WCA_CLIENT_ID: MOCK_CLIENT_ID,
		WCA_CLIENT_SECRET: MOCK_CLIENT_SECRET
	});
});

// ---------------------------------------------------------------- helpers

function jar() {
	const store = new Map<string, string>();
	return {
		store,
		get: (name: string) => store.get(name),
		getAll: () => [...store].map(([name, value]) => ({ name, value })),
		set: (name: string, value: string) => void store.set(name, value),
		delete: (name: string) => void store.delete(name),
		serialize: () => ''
	};
}
type Jar = ReturnType<typeof jar>;

function ev(url: string, locals: App.Locals, cookies: Jar, request?: Request) {
	return {
		request: request ?? new Request(url),
		url: new URL(url),
		locals,
		cookies,
		params: {},
		getClientAddress: () => '203.0.113.9',
		setHeaders: () => {}
	};
}

let n = 0;
async function member(handle?: string) {
	n++;
	const h = handle ?? `cuber_${n}`;
	return login({ email: `${h}@test.invalid`, name: h, handle: h });
}

/**
 * Full claim through the mock: /me/wca/claim -> mock /oauth/authorize (browser step) ->
 * /me/wca/callback. `as` is the mock user query (`wca_id=...`, `fail=1`, `deny=1`).
 */
async function claim(locals: App.Locals, as: string, cookies = jar()) {
	const start = await run(claimGET, ev('http://app.test/me/wca/claim', locals, cookies));
	if (start.kind !== 'redirect') throw new Error(`claim: ${JSON.stringify(start)}`);
	const mockUser = Object.fromEntries(new URLSearchParams(as));
	const user = {
		wcaId: mockUser.wca_id && mockUser.wca_id !== 'none' ? mockUser.wca_id : null,
		fail: mockUser.fail === '1',
		deny: mockUser.deny === '1'
	};
	const auth = await fetch(start.location, {
		redirect: 'manual',
		headers: { cookie: `mock_user=${encodeURIComponent(JSON.stringify(user))}` }
	});
	expect(auth.status).toBe(302);
	const callback = auth.headers.get('location')!;
	const out = await run(callbackGET, ev(callback, locals, cookies));
	return { out, cookies, callback, authorize: start.location };
}

const resultOf = (o: { kind: string; location?: string }) =>
	o.kind === 'redirect' ? new URL(o.location!, 'http://x').searchParams.get('result') : o.kind;

async function links(userId: string) {
	return db.select().from(schema.wcaLinks).where(eq(schema.wcaLinks.userId, userId));
}

async function importFixture(opts: { force?: boolean } = {}) {
	return runWcaImport({
		db,
		workDir: await mkdtemp(join(tmpdir(), 'wca-work-')),
		force: opts.force
	});
}

// ---------------------------------------------------------------- claim

describe('claim', () => {
	it('redirects to WCA with PKCE + state and a short-lived cookie bound to the user', async () => {
		const a = await member();
		const cookies = jar();
		const out = await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, cookies));
		expect(out.kind).toBe('redirect');
		const url = new URL((out as { location: string }).location);
		expect(url.origin).toBe(mock.url);
		expect(url.searchParams.get('scope')).toBe('public');
		expect(url.searchParams.get('code_challenge_method')).toBe('S256');
		expect(url.searchParams.get('redirect_uri')).toBe('http://app.test/me/wca/callback');
		expect(cookies.store.has('wca_oauth')).toBe(true);
	});

	it('success links the WCA ID, stores no token and is audited', async () => {
		const a = await member();
		const { out, cookies } = await claim(a.locals, 'wca_id=2019DELA01');
		expect(resultOf(out)).toBe('claimed');
		expect(cookies.store.has('wca_oauth')).toBe(false);
		const rows = await links(a.userId);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			wcaId: '2019DELA01',
			wcaUserId: mockWcaUserId('2019DELA01'),
			status: 'active'
		});
		expect(await countWhere(db, 'audit_log', 'action', 'wca.claim')).toBe(1);
		// Nothing token-like reached the database.
		expect(await db.$count(schema.account)).toBe(0);

		const page = await run(wcaLoad, ev('http://app.test/me/wca?result=claimed', a.locals, jar()));
		const data = (page as { data: Record<string, unknown> }).data;
		expect(data.result).toBe('claimed');
		expect(data.link).toMatchObject({ wcaId: '2019DELA01' });
		expect(data.official).toBeNull();

		// Claiming the same ID again just re-verifies it.
		expect(resultOf((await claim(a.locals, 'wca_id=2019DELA01')).out)).toBe('already_yours');
		expect(await links(a.userId)).toHaveLength(1);
	});

	it('a WCA account without a WCA ID saves nothing', async () => {
		const a = await member();
		expect(resultOf((await claim(a.locals, 'wca_id=none')).out)).toBe('no_wca_id');
		expect(await links(a.userId)).toHaveLength(0);
	});

	it('cancel on the WCA page returns quietly', async () => {
		const a = await member();
		const { out } = await claim(a.locals, 'deny=1');
		expect(out).toEqual({ kind: 'redirect', status: 303, location: '/me/wca' });
		expect(await links(a.userId)).toHaveLength(0);
	});

	it('WCA errors (5xx) and network failures are "unreachable" and change nothing', async () => {
		const a = await member();
		expect(resultOf((await claim(a.locals, 'wca_id=2019DELA01&fail=1')).out)).toBe('unreachable');

		const cookies = jar();
		const start = await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, cookies));
		const auth = await fetch((start as { location: string }).location, { redirect: 'manual' });
		process.env.WCA_BASE_URL = 'http://127.0.0.1:1';
		const out = await run(callbackGET, ev(auth.headers.get('location')!, a.locals, cookies));
		expect(resultOf(out)).toBe('unreachable');
		expect(await links(a.userId)).toHaveLength(0);
	});

	it('a wrong state or another user\'s cookie is "expired"', async () => {
		const a = await member();
		const b = await member();
		const cookies = jar();
		await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, cookies));
		const bad = await run(
			callbackGET,
			ev('http://app.test/me/wca/callback?code=x&state=wrong', a.locals, cookies)
		);
		expect(resultOf(bad)).toBe('expired');

		const c2 = jar();
		const start = await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, c2));
		const auth = await fetch((start as { location: string }).location, { redirect: 'manual' });
		const stolen = await run(callbackGET, ev(auth.headers.get('location')!, b.locals, c2));
		expect(resultOf(stolen)).toBe('expired');
		expect(await links(b.userId)).toHaveLength(0);
	});

	it('one WCA ID per account', async () => {
		const a = await member();
		await claim(a.locals, 'wca_id=2019DELA01');
		expect(resultOf((await claim(a.locals, 'wca_id=2016SANT02')).out)).toBe('has_other');
		const rows = await links(a.userId);
		expect(rows.map((r) => r.wcaId)).toEqual(['2019DELA01']);
	});

	it('needs login and a profile', async () => {
		const none = await run(
			claimGET,
			ev('http://app.test/me/wca/claim', { user: null, session: null, profile: null }, jar())
		);
		expect(none).toMatchObject({ kind: 'redirect', location: '/login' });
		const a = await login({ email: 'noprofile@test.invalid' });
		const out = await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, jar()));
		expect(out).toMatchObject({ kind: 'redirect', location: '/welcome' });
	});

	it('without WCA keys the page says it is not set up', async () => {
		delete process.env.WCA_CLIENT_ID;
		const a = await member();
		const out = await run(claimGET, ev('http://app.test/me/wca/claim', a.locals, jar()));
		expect(resultOf(out)).toBe('not_configured');
		const page = await run(wcaLoad, ev('http://app.test/me/wca', a.locals, jar()));
		expect((page as { data: { configured: boolean } }).data.configured).toBe(false);
	});
});

// ---------------------------------------------------------------- taken + disputes

describe('WCA ID taken by another account', () => {
	async function takenSetup() {
		const holder = await member();
		await claim(holder.locals, 'wca_id=2019DELA01');
		const claimant = await member();
		const { out, cookies } = await claim(claimant.locals, 'wca_id=2019DELA01');
		return { holder, claimant, out, cookies };
	}

	const dispute = (locals: App.Locals, cookies: Jar, data: Record<string, string>) =>
		run(
			wcaActions.dispute,
			ev(
				'http://app.test/me/wca?/dispute',
				locals,
				cookies,
				formRequest('http://app.test/me/wca', data)
			)
		);

	it('shows the dispute form and files a report', async () => {
		const { holder, claimant, out, cookies } = await takenSetup();
		expect(resultOf(out)).toBe('taken');
		expect(await links(claimant.userId)).toHaveLength(0);
		expect((await links(holder.userId))[0].status).toBe('active');

		const page = await run(
			wcaLoad,
			ev('http://app.test/me/wca?result=taken', claimant.locals, cookies)
		);
		expect((page as { data: { dispute: unknown } }).data.dispute).toEqual({ wcaId: '2019DELA01' });

		const short = await dispute(claimant.locals, cookies, { reason: 'mine', note: 'mine' });
		expect(short).toMatchObject({ kind: 'fail', status: 400 });

		const ok = await dispute(claimant.locals, cookies, {
			reason: 'mine',
			note: 'I logged in to WCA as this person; that is me.'
		});
		expect(ok).toMatchObject({ kind: 'data', data: { action: 'dispute', filed: true } });
		const [report] = await db.select().from(schema.reports);
		expect(report).toMatchObject({
			targetType: 'wca_link',
			targetId: disputeTarget('2019DELA01', mockWcaUserId('2019DELA01')),
			reporterId: claimant.userId,
			reason: 'other',
			status: 'open'
		});
		// The proof cookie is used up.
		expect(cookies.store.has('wca_dispute')).toBe(false);
	});

	it('refuses a dispute without a fresh WCA login, and a second one for the same ID', async () => {
		const { claimant, cookies } = await takenSetup();
		const noProof = await dispute(claimant.locals, jar(), {
			reason: 'mine',
			note: 'Trust me, this is my WCA ID.'
		});
		expect(noProof).toMatchObject({ kind: 'fail', status: 400 });

		const form = { reason: 'impersonation', note: 'Someone else claimed my WCA ID.' };
		const saved = new Map(cookies.store);
		await dispute(claimant.locals, cookies, form);
		const again = await dispute(claimant.locals, jar(), form);
		expect(again.kind).toBe('fail');
		const dup = await fileWcaDispute(db, {
			userId: claimant.userId,
			wcaId: '2019DELA01',
			wcaUserId: mockWcaUserId('2019DELA01'),
			form: { reason: 'mine', note: 'Second try at the same dispute.' }
		});
		expect(dup).toEqual({ ok: false, error: 'already_filed' });
		expect(saved.has('wca_dispute')).toBe(true);
		expect(await db.$count(schema.reports)).toBe(1);
	});

	it('rate limits disputes to 3 a day', async () => {
		const claimant = await member();
		const ids = ['2019DELA01', '2016SANT02', '2017REYE03', '2018BAUT01'];
		for (const id of ids) {
			const h = await member();
			await claimWcaId(db, h.userId, {
				id: mockWcaUserId(id),
				wcaId: id,
				name: '',
				countryIso2: 'PH'
			});
		}
		const results = [];
		for (const id of ids) {
			results.push(
				await fileWcaDispute(db, {
					userId: claimant.userId,
					wcaId: id,
					wcaUserId: mockWcaUserId(id),
					form: { reason: 'mine', note: 'This WCA ID belongs to me.' }
				})
			);
		}
		expect(results.slice(0, 3).every((r) => r.ok)).toBe(true);
		expect(results[3]).toEqual({ ok: false, error: 'rate_limited' });
	});

	it('resolveWcaDispute upheld: revokes the old link, activates the claimant, logs and notifies', async () => {
		const { holder, claimant, cookies } = await takenSetup();
		await dispute(claimant.locals, cookies, {
			reason: 'mine',
			note: 'I logged in to WCA as this person; that is me.'
		});
		const [report] = await db.select().from(schema.reports);
		const mod = await login({ email: 'mod@test.invalid', handle: 'the_mod', role: 'mod' });

		expect(await resolveWcaDispute(db, report.id, 'upheld', mod.userId)).toEqual({
			ok: true,
			decision: 'upheld'
		});
		const [old] = await links(holder.userId);
		expect(old.status).toBe('revoked');
		expect(old.unlinkedAt).toBeInstanceOf(Date);
		const [fresh] = await links(claimant.userId);
		expect(fresh).toMatchObject({ wcaId: '2019DELA01', status: 'active' });

		const [r] = await db.select().from(schema.reports);
		expect(r).toMatchObject({ status: 'actioned', handledBy: mod.userId });
		const [action] = await db.select().from(schema.modActions);
		expect(action).toMatchObject({
			modId: mod.userId,
			targetType: 'wca_link',
			targetId: '2019DELA01',
			targetUserId: holder.userId,
			action: 'wca_link.revoke'
		});
		expect(await countWhere(db, 'audit_log', 'action', 'wca.dispute_uphold')).toBe(1);
		const notice = async (id: string) =>
			(await db.select().from(schema.profiles).where(eq(schema.profiles.userId, id)))[0].notice;
		expect(await notice(holder.userId)).toBe('wca_revoked');
		expect(await notice(claimant.userId)).toBe('wca_dispute_upheld');

		// The holder sees the notice on /me/wca and can dismiss it.
		const holderLocals = await localsFor(holder.cookieHeader);
		const page = await run(wcaLoad, ev('http://app.test/me/wca', holderLocals, jar()));
		expect((page as { data: { notice: string; link: unknown } }).data).toMatchObject({
			notice: 'wca_revoked',
			link: null
		});

		expect(await resolveWcaDispute(db, report.id, 'upheld', mod.userId)).toEqual({
			ok: false,
			error: 'not_open'
		});
	});

	it('resolveWcaDispute rejected: nothing moves, the claimant is told', async () => {
		const { holder, claimant, cookies } = await takenSetup();
		await dispute(claimant.locals, cookies, {
			reason: 'mine',
			note: 'I logged in to WCA as this person; that is me.'
		});
		const [report] = await db.select().from(schema.reports);
		expect(await resolveWcaDispute(db, report.id, 'rejected', 'mod-1')).toEqual({
			ok: true,
			decision: 'rejected'
		});
		expect((await links(holder.userId))[0].status).toBe('active');
		expect(await links(claimant.userId)).toHaveLength(0);
		expect((await db.select().from(schema.reports))[0].status).toBe('dismissed');
		expect(await resolveWcaDispute(db, 999_999, 'upheld', 'mod-1')).toEqual({
			ok: false,
			error: 'not_found'
		});
	});
});

// ---------------------------------------------------------------- unlink, hide, indexes

describe('unlink', () => {
	const unlink = (locals: App.Locals, data: Record<string, string>) =>
		run(
			wcaActions.unlink,
			ev(
				'http://app.test/me/wca?/unlink',
				locals,
				jar(),
				formRequest('http://app.test/me/wca', data)
			)
		);

	it('needs a fresh session and the confirm box, then sets unlinked', async () => {
		const a = await member();
		await claim(a.locals, 'wca_id=2019DELA01');

		expect(await unlink(a.locals, {})).toMatchObject({ kind: 'fail', status: 400 });

		await db
			.update(schema.session)
			.set({ createdAt: new Date(Date.now() - 11 * 60 * 1000) })
			.where(eq(schema.session.userId, a.userId));
		const stale = await localsFor(a.cookieHeader);
		expect(await unlink(stale, { confirm: 'on' })).toMatchObject({
			kind: 'fail',
			status: 403,
			data: { stale: true }
		});
		expect((await links(a.userId))[0].status).toBe('active');

		await db
			.update(schema.session)
			.set({ createdAt: new Date() })
			.where(eq(schema.session.userId, a.userId));
		const fresh = await localsFor(a.cookieHeader);
		expect(await unlink(fresh, { confirm: 'on' })).toMatchObject({
			kind: 'data',
			data: { unlinked: '2019DELA01' }
		});
		const [row] = await links(a.userId);
		expect(row.status).toBe('unlinked');
		expect(row.unlinkedAt).toBeInstanceOf(Date);
		expect(await countWhere(db, 'audit_log', 'action', 'wca.unlink')).toBe(1);

		// Re-claim is allowed any time, and someone else may claim it too.
		expect(resultOf((await claim(fresh, 'wca_id=2019DELA01')).out)).toBe('claimed');
		expect(await links(a.userId)).toHaveLength(2);
	});

	it('the partial unique indexes still hold', async () => {
		const a = await member();
		const b = await member();
		const row = (userId: string, wcaId: string, status: 'active' | 'unlinked' = 'active') => ({
			userId,
			wcaId,
			wcaUserId: 1,
			status
		});
		await db.insert(schema.wcaLinks).values(row(a.userId, '2019DELA01'));
		await expect(db.insert(schema.wcaLinks).values(row(b.userId, '2019DELA01'))).rejects.toThrow();
		await expect(db.insert(schema.wcaLinks).values(row(a.userId, '2016SANT02'))).rejects.toThrow();
		await db.insert(schema.wcaLinks).values(row(b.userId, '2019DELA01', 'unlinked'));
		await db.insert(schema.wcaLinks).values(row(b.userId, '2019DELA01', 'unlinked'));
		await expect(db.insert(schema.wcaLinks).values(row(b.userId, 'bad-id'))).rejects.toThrow();
	});
});

// ---------------------------------------------------------------- import

const PH_COUNT = 20;

describe('wca-import', () => {
	it('imports Philippine persons and ranks from the fixture', async () => {
		const result = await importFixture();
		expect(result.status).toBe('ok');
		expect(result.detail).toMatchObject({
			exportDate: MOCK_EXPORT_DATE,
			persons: PH_COUNT,
			ranksSingle: 48,
			ranksAverage: 48
		});
		expect(await db.$count(schema.wcaPersons)).toBe(PH_COUNT);
		const persons = await db.select().from(schema.wcaPersons);
		expect(persons.every((p) => p.countryId === 'Philippines')).toBe(true);
		expect(persons.find((p) => p.wcaId === '2016FORE01')).toBeUndefined();
		expect(persons.find((p) => p.wcaId === '2017MOVE01')).toBeUndefined();

		const [ana] = await db
			.select()
			.from(schema.wcaRanks)
			.where(and(eq(schema.wcaRanks.wcaId, '2019DELA01'), eq(schema.wcaRanks.eventId, '333')));
		expect(ana).toMatchObject({
			bestSingle: 910,
			bestAverage: 1008,
			countryRankSingle: 1,
			countryRankAverage: 1,
			exportDate: '2026-12-10'
		});
		expect(await db.$count(schema.wcaRanks, eq(schema.wcaRanks.eventId, '333oh'))).toBe(12);

		// Every rank row matches the fixture TSV.
		const tsv = await readFile(join(FIXTURE_DIR, 'WCA_export_ranks_single.tsv'), 'utf8');
		const phIds = new Set(persons.map((p) => p.wcaId));
		const expected = tsv
			.trim()
			.split('\n')
			.slice(1)
			.map((l) => l.split('\t'))
			.filter(([, id, ev]) => phIds.has(id) && ev !== '333ft');
		const rows = await db.select().from(schema.wcaRanks);
		expect(rows).toHaveLength(expected.length);
		for (const [best, id, eventId, , , cr] of expected) {
			const row = rows.find((r) => r.wcaId === id && r.eventId === eventId)!;
			expect([row.bestSingle, row.countryRankSingle]).toEqual([Number(best), Number(cr)]);
		}

		const runs = await db.select().from(schema.jobRuns);
		expect(runs).toHaveLength(1);
		expect(runs[0]).toMatchObject({ name: JOB_NAME, status: 'ok' });
	});

	it('skips an export it already imported, unless forced', async () => {
		expect((await importFixture()).status).toBe('ok');
		expect((await importFixture()).status).toBe('skipped');
		expect((await importFixture({ force: true })).status).toBe('ok');
		const statuses = (await db.select().from(schema.jobRuns)).map((r) => r.status);
		expect(statuses.sort()).toEqual(['ok', 'ok', 'skipped']);
	});

	it('records a failed run when WCA is down', async () => {
		process.env.WCA_BASE_URL = 'http://127.0.0.1:1';
		const result = await importFixture();
		expect(result.status).toBe('failed');
		const [run1] = await db.select().from(schema.jobRuns);
		expect(run1.status).toBe('failed');
		expect(await db.$count(schema.wcaPersons)).toBe(0);
	});

	it('keeps the last 50 runs per job', async () => {
		for (let i = 0; i < 55; i++) {
			await recordRun(db, JOB_NAME, new Date(Date.UTC(2026, 0, 1, 0, i)), 'skipped', { i });
		}
		await recordRun(db, 'purge', new Date(), 'ok', {});
		const runs = await db.select().from(schema.jobRuns).where(eq(schema.jobRuns.name, JOB_NAME));
		expect(runs).toHaveLength(50);
		expect(Math.min(...runs.map((r) => (r.detail as { i: number }).i))).toBe(5);
		expect(await db.$count(schema.jobRuns)).toBe(51);
	});

	it('marks a linked ID that vanished, deletes unlinked ones, imports linked non-PH IDs', async () => {
		const a = await member();
		const b = await member();
		await claimWcaId(db, a.userId, { id: 1, wcaId: '2017REYE03', name: '', countryIso2: 'PH' });
		await claimWcaId(db, b.userId, { id: 2, wcaId: '2016FORE01', name: '', countryIso2: 'US' });
		expect((await importFixture()).status).toBe('ok');
		expect(await db.$count(schema.wcaPersons)).toBe(PH_COUNT + 1);
		const [foreign] = await db
			.select()
			.from(schema.wcaPersons)
			.where(eq(schema.wcaPersons.wcaId, '2016FORE01'));
		expect(foreign.countryId).toBe('USA');

		// Next export: 2017REYE03 (linked) and 2018BAUT01 (not linked) are gone.
		const dir = await mkdtemp(join(tmpdir(), 'wca-fixture-src-'));
		await cp(FIXTURE_DIR, dir, { recursive: true });
		for (const file of [
			'WCA_export_persons.tsv',
			'WCA_export_ranks_single.tsv',
			'WCA_export_ranks_average.tsv'
		]) {
			const text = await readFile(join(dir, file), 'utf8');
			await writeFile(
				join(dir, file),
				text
					.split('\n')
					.filter((l) => !/\t(2017REYE03|2018BAUT01)\t/.test(l))
					.join('\n')
			);
		}
		mock.setExport('2026-12-17T00:30:33Z', buildFixtureZip(dir));
		const second = await importFixture();
		expect(second.status).toBe('ok');
		expect(second.detail).toMatchObject({ removed: 1, missing: 1, persons: PH_COUNT - 1 });

		const [gone] = await db
			.select()
			.from(schema.wcaPersons)
			.where(eq(schema.wcaPersons.wcaId, '2017REYE03'));
		expect(gone.missingSince).toBe('2026-12-17');
		expect(await countWhere(db, 'wca_persons', 'wca_id', '2018BAUT01')).toBe(0);
		expect(await countWhere(db, 'wca_ranks', 'wca_id', '2018BAUT01')).toBe(0);
		expect(await countWhere(db, 'wca_ranks', 'wca_id', '2017REYE03')).toBe(0);

		const page = await run(wcaLoad, ev('http://app.test/me/wca', a.locals, jar()));
		expect(
			(page as { data: { official: { missingSince: string } } }).data.official.missingSince
		).toBe('2026-12-17');
	});

	it('fails without touching official data when an export has no Philippine persons', async () => {
		expect((await importFixture()).status).toBe('ok');
		const dir = await mkdtemp(join(tmpdir(), 'wca-fixture-src-'));
		await cp(FIXTURE_DIR, dir, { recursive: true });
		const persons = await readFile(join(dir, 'WCA_export_persons.tsv'), 'utf8');
		await writeFile(
			join(dir, 'WCA_export_persons.tsv'),
			persons
				.split('\n')
				.filter((l) => !l.endsWith('\tPhilippines'))
				.join('\n')
		);
		mock.setExport('2026-12-17T00:30:33Z', buildFixtureZip(dir));
		const broken = await importFixture();
		expect(broken.status).toBe('failed');
		expect(String(broken.detail.error)).toContain('no Philippine persons');
		expect(await db.$count(schema.wcaPersons)).toBe(PH_COUNT);
		expect(await db.$count(schema.wcaRanks)).toBeGreaterThan(0);
	});
});

// ---------------------------------------------------------------- public views

describe('official data on profiles and the official board', () => {
	it('profile shows the badge and official results unless hide_wca_id', async () => {
		const a = await member('ana_official');
		await claim(a.locals, 'wca_id=2019DELA01');

		let p = await loadPublicProfile(db, 'ana_official');
		expect(p?.wca).toMatchObject({ wcaId: '2019DELA01', results: [], attribution: null });

		await importFixture();
		p = await loadPublicProfile(db, 'ana_official');
		expect(p?.wca?.url).toBe('https://www.worldcubeassociation.org/persons/2019DELA01');
		expect(p?.wca?.ph).toBe(true);
		expect(p?.wca?.results.map((r) => r.eventId)).toEqual(['333', '222', '333oh']);
		expect(p?.wca?.results[0]).toMatchObject({ single: '9.10', average: '10.08', rankSingle: 1 });
		expect(p?.wca?.attribution).toContain('as of December 10, 2026');
		expect(JSON.stringify(p)).not.toMatch(/gender|birth/i);

		await run(
			wcaActions.hide,
			ev(
				'http://app.test/me/wca?/hide',
				a.locals,
				jar(),
				formRequest('http://app.test/me/wca', { hideWcaId: 'on' })
			)
		);
		p = await loadPublicProfile(db, 'ana_official');
		expect(p?.wca).toBeNull();
		expect(JSON.stringify(p)).not.toContain('2019DELA01');
	});

	it('the official board pages PH ranks, links claimed profiles and carries the attribution', async () => {
		const empty = await run(
			officialLoad,
			ev(
				'http://app.test/leaderboards/official',
				{
					user: null,
					session: null,
					profile: null
				},
				jar()
			)
		);
		expect(
			(empty as { data: { attribution: unknown; ranking: { rows: unknown[] } } }).data
		).toMatchObject({
			attribution: null,
			ranking: { rows: [] }
		});

		const a = await member('ana_board');
		await claim(a.locals, 'wca_id=2019DELA01');
		const h = await member('hidden_board');
		await claimWcaId(db, h.userId, { id: 9, wcaId: '2016SANT02', name: '', countryIso2: 'PH' });
		await db
			.update(schema.profiles)
			.set({ hideWcaId: true })
			.where(eq(schema.profiles.userId, h.userId));
		await importFixture();

		const out = await run(
			officialLoad,
			ev(
				'http://app.test/leaderboards/official?event=333&type=single',
				{ user: null, session: null, profile: null },
				jar()
			)
		);
		const data = (
			out as {
				data: {
					attribution: string;
					ranking: Awaited<ReturnType<typeof officialRanking>>;
				};
			}
		).data;
		expect(data.attribution).toBe(
			'This information is based on competition results owned and maintained by the World Cube Association, published at https://worldcubeassociation.org/results as of December 10, 2026.'
		);
		const rows = data.ranking.rows;
		expect(rows).toHaveLength(20);
		expect(rows.map((r) => r.rank)).toEqual([...rows.map((r) => r.rank)].sort((x, y) => x - y));
		expect(rows.find((r) => r.wcaId === '2019DELA01')).toMatchObject({
			handle: 'ana_board',
			result: '9.10',
			personUrl: 'https://www.worldcubeassociation.org/persons/2019DELA01'
		});
		expect(rows.find((r) => r.wcaId === '2016SANT02')?.handle).toBeNull();
		expect(rows.find((r) => r.wcaId === '2016FORE01')).toBeUndefined();

		const oh = await officialRanking(db, { event: '333oh', type: 'average', page: 1 });
		expect(oh.rows).toHaveLength(12);
		const bad = await officialRanking(db, { event: 'nope', type: 'single', page: 99 });
		expect(bad.query).toEqual({ event: '333', type: 'single', page: 1 });
	});
});
