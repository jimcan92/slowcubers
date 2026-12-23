import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Db } from '../../src/lib/server/db/index.ts';
import { requestFriend } from '../../src/lib/server/friends.ts';
import {
	_queueCount,
	inTurn,
	limitWaits,
	LOCK_TIMEOUT_MS,
	MAX_WAITING,
	MemberBusy,
	STATEMENT_TIMEOUT_MS,
	TURN_TIMEOUT_MS
} from '../../src/lib/server/member-turn.ts';
import { deleteSolves, syncSolves } from '../../src/lib/server/solves.ts';
import { POST as deletePOST } from '../../src/routes/api/solves/delete/+server.ts';
import { POST as syncPOST } from '../../src/routes/api/solves/sync/+server.ts';
import { event, freshDb, jsonRequest, login, restoreEnv, solve, type Login } from './helpers.ts';

let db: Db;
let ana: Login;
let ben: Login;

beforeEach(async () => {
	db = await freshDb();
	ana = await login({ email: 'ana@test.invalid', handle: 'ana' });
	ben = await login({ email: 'ben@test.invalid', handle: 'ben' });
});

afterAll(restoreEnv);

const one = () => [solve()] as never;
const setting = async (on: Db, name: string) => {
	const res = (await on.execute(sql`select current_setting(${name}) as v`)) as unknown as {
		rows: { v: string }[];
	};
	return res.rows[0].v;
};

/** The same database; `begun` is told about every transaction before it takes a connection. */
function watched(begun: () => Promise<void> | void, ended: () => void = () => {}): Db {
	return new Proxy(db, {
		get(target, key) {
			if (key !== 'transaction') return Reflect.get(target, key);
			return async (work: never) => {
				try {
					await begun();
					return await target.transaction(work);
				} finally {
					ended();
				}
			};
		}
	});
}

describe('one member at a time', () => {
	it('30 syncs and deletes at once use one connection; most are told to wait', async () => {
		let open = 0;
		let most = 0;
		const watch = watched(
			() => void (most = Math.max(most, ++open)),
			() => void open--
		);
		const all = Array.from({ length: 30 }, (_, i) =>
			i % 2
				? deleteSolves(watch, ana.userId, [crypto.randomUUID()])
				: syncSolves(watch, ana.userId, one())
		);
		// Someone else is not held up.
		const other = syncSolves(db, ben.userId, one());
		const results = await Promise.all(all);
		expect(results.slice(0, MAX_WAITING + 1).every((r) => r.ok)).toBe(true);
		expect(results.slice(MAX_WAITING + 1)).toEqual(
			Array(29 - MAX_WAITING).fill({ ok: false, status: 429, error: 'busy' })
		);
		expect(most).toBe(1);
		expect((await other).ok).toBe(true);
		expect(_queueCount()).toBe(0);
		expect((await syncSolves(db, ana.userId, one())).ok).toBe(true);
	});

	it('the endpoints answer 429 with a time to wait', async () => {
		let free = () => {};
		const held = inTurn(ana.userId, () => new Promise<void>((done) => (free = done)));
		const waiting = Array.from({ length: MAX_WAITING }, () => inTurn(ana.userId, async () => {}));
		for (const [post, body] of [
			[syncPOST, { solves: one() }],
			[deletePOST, { clientIds: [crypto.randomUUID()] }]
		] as const) {
			const res = (await post(
				event(jsonRequest('http://x/', body), ana.locals) as never
			)) as Response;
			expect(res.status).toBe(429);
			expect(res.headers.get('retry-after')).toBe('5');
			expect(await res.json()).toEqual({ error: 'busy' });
		}
		// Friends actions of the same member wait in the same line.
		expect(await requestFriend(db, ana.locals.profile!, { handle: 'ben' })).toMatchObject({
			ok: false,
			status: 429
		});
		free();
		await Promise.all([held, ...waiting]);
		expect(_queueCount()).toBe(0);
	});

	it('a call that fails lets the next one run, in order', async () => {
		const order: number[] = [];
		const step = (n: number, fails = false) =>
			inTurn('x', async () => {
				order.push(n);
				if (fails) throw new Error(`no ${n}`);
				return n;
			});
		const out = await Promise.allSettled([step(1), step(2, true), step(3)]);
		expect(out.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
		expect(order).toEqual([1, 2, 3]);
		expect(_queueCount()).toBe(0);
	});

	it('limits every wait, for this transaction only', async () => {
		await db.transaction(async (t) => {
			const tx = t as unknown as Db;
			await limitWaits(tx);
			expect(await setting(tx, 'lock_timeout')).toBe(`${LOCK_TIMEOUT_MS / 1000}s`);
			expect(await setting(tx, 'statement_timeout')).toBe(`${STATEMENT_TIMEOUT_MS / 1000}s`);
		});
		expect(await setting(db, 'lock_timeout')).toBe('0');
		expect(await setting(db, 'statement_timeout')).toBe('0');

		// Syncs and deletes do nothing outside such a transaction.
		const only = new Proxy(db, {
			get(target, key) {
				if (key === 'transaction') return target.transaction.bind(target);
				throw new Error(`${String(key)} without a time limit`);
			}
		});
		const [s] = one() as { clientId: string }[];
		expect((await syncSolves(only, ana.userId, [s] as never)).ok).toBe(true);
		expect(await deleteSolves(only, ana.userId, [s.clientId])).toEqual({
			ok: true,
			deleted: [s.clientId]
		});
	});

	it('a call that never ends does not keep the member waiting for ever', async () => {
		vi.useFakeTimers();
		try {
			const hung = inTurn('x', () => new Promise(() => {}));
			const next = inTurn('x', async () => 'next');
			const failed = expect(hung).rejects.toBeInstanceOf(MemberBusy);
			await vi.advanceTimersByTimeAsync(TURN_TIMEOUT_MS);
			await failed;
			expect(await next).toBe('next');
			expect(_queueCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([
		['lock timeout', '55P03'],
		['statement timeout', '57014'],
		['deadlock', '40P01']
	])('a %s is the busy answer', async (what, code) => {
		// PGlite has one connection, so the answer of Postgres is made here.
		const locked = watched(() => {
			throw new Error('Failed query', {
				cause: Object.assign(new Error(what), { code })
			});
		});
		expect(await syncSolves(locked, ana.userId, one())).toMatchObject({ status: 429 });
		expect(await deleteSolves(locked, ana.userId, [])).toMatchObject({ status: 429 });
		expect(await requestFriend(locked, ana.locals.profile!, { handle: 'ben' })).toMatchObject({
			status: 429
		});
		await expect(inTurn('x', () => Promise.reject(new Error('other')))).rejects.not.toBeInstanceOf(
			MemberBusy
		);
		expect(_queueCount()).toBe(0);
	});
});
