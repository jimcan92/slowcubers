import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { handle as hooks } from '../../src/hooks.server.ts';
import {
	purge,
	restoreAccount,
	softDeleteAccount
} from '../../src/lib/server/accounts/deletion.ts';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { expireRequests, REQUEST_DAYS } from '../../src/lib/server/friend-expiry.ts';
import {
	_pastBestsCount,
	declineRequest,
	friendsBoard,
	friendView,
	listReceived,
	MAX_FRIENDS,
	MAX_SENT,
	NEUTRAL,
	REQUESTS_PER_DAY,
	requestFriend,
	startOfToday
} from '../../src/lib/server/friends.ts';
import { _resetRateLimits } from '../../src/lib/server/http.ts';
import { MemberBusy } from '../../src/lib/server/member-turn.ts';
import { deleteSolves, syncSolves } from '../../src/lib/server/solves.ts';
import { GET as countGET } from '../../src/routes/api/friends/requests/+server.ts';
import {
	actions as friendsActions,
	load as friendsLoad
} from '../../src/routes/friends/+page.server.ts';
import { load as viewLoad } from '../../src/routes/friends/[handle]/+page.server.ts';
import {
	actions as addActions,
	load as addLoad
} from '../../src/routes/friends/add/[code]/+page.server.ts';
import { load as boardLoad } from '../../src/routes/leaderboards/friends/+page.server.ts';
import { GET as exportGET } from '../../src/routes/me/data/export.json/+server.ts';
import {
	countWhere,
	event,
	formRequest,
	freshDb,
	localsFor,
	login,
	restoreEnv,
	run,
	solve,
	type Login,
	type Outcome
} from './helpers.ts';

let db: Db;
let ana: Login;
let ben: Login;

const DAY = 24 * 60 * 60 * 1000;

const join = (handle: string, over: Parameters<typeof login>[0] | object = {}) =>
	login({ email: `${handle}@test.invalid`, name: `Real ${handle}`, handle, ...over });

beforeEach(async () => {
	db = await freshDb();
	ana = await join('ana', { displayName: 'Ana' });
	ben = await join('ben', { displayName: 'Ben' });
});

afterAll(restoreEnv);

const again = async (who: Login) => {
	who.locals = await localsFor(who.cookieHeader);
};

type Name = keyof typeof friendsActions;
const act = (who: Login, name: Name, data: Record<string, string> = {}) =>
	run(friendsActions[name], event(formRequest(`http://x/friends?/${name}`, data), who.locals));

const ask = (who: Login, handle: string) => act(who, 'request', { handle });

/** What the browser gets back from an action. */
const said = (out: Outcome) => (out as { data: Record<string, unknown> }).data;
const neutral = { kind: 'data', data: { section: 'add', message: NEUTRAL } };

interface FriendsPage {
	received: { handle: string }[];
	friends: { handle: string }[];
	sent: { handle: string }[];
	blocked: { handle: string }[];
	link: string;
	accept: string;
	sharing: Record<string, boolean>;
	askSharing: boolean;
}

async function page(who: Login): Promise<FriendsPage> {
	const out = await run(friendsLoad, event(new Request('http://x/friends'), who.locals));
	expect(out.kind).toBe('data');
	return (out as unknown as { data: FriendsPage }).data;
}

const handles = (rows: { handle: string }[]) => rows.map((r) => r.handle);

/** Received, friends, sent and blocked, by handle. */
async function lists(who: Login) {
	const { received, friends, sent, blocked } = await page(who);
	return [received, friends, sent, blocked].map(handles);
}

const codeOf = async (who: Login) => (await page(who)).link.split('/').at(-1)!;

const link = (who: Login | null, code: string) =>
	run(
		addLoad,
		event(new Request(`http://x/friends/add/${code}`), who?.locals, { params: { code } })
	);

const askByLink = (who: Login, code: string) =>
	run(
		addActions.default,
		event(formRequest(`http://x/friends/add/${code}`, {}), who.locals, { params: { code } })
	);

const view = (who: Login | null, handle: string, query = '') =>
	run(
		viewLoad,
		event(new Request(`http://x/friends/${handle}${query}`), who?.locals, { params: { handle } })
	);

const NOT_FOUND = { kind: 'error', status: 404 };

const setStatus = (who: Login, status: 'active' | 'limited' | 'banned') =>
	db.update(schema.profiles).set({ status }).where(eq(schema.profiles.userId, who.userId));

async function befriend(x: Login, y: Login) {
	const [hx, hy] = [x, y].map((l) => l.locals.profile!.handle);
	await act(y, 'acceptFrom', { accept: 'handle' });
	expect(await ask(x, hy)).toEqual(neutral);
	expect((await act(y, 'accept', { handle: hx })).kind).toBe('data');
}

const pairs = () => db.select().from(schema.friendships);

async function crowd(n: number) {
	const ids = Array.from({ length: n }, (_, i) => `crowd${String(i).padStart(3, '0')}`);
	await db
		.insert(schema.user)
		.values(ids.map((id) => ({ id, name: id, email: `${id}@test.invalid` })));
	await db.insert(schema.profiles).values(
		ids.map((id) => ({
			userId: id,
			handle: id,
			displayName: id,
			ageBracket: '18_plus' as const
		}))
	);
	return ids;
}

/** The SQL that `work` sends. */
async function statements(work: () => Promise<unknown>): Promise<string[]> {
	const sent: string[] = [];
	const client = db.$client as Record<string, (...a: unknown[]) => unknown>;
	const { transaction, query } = client;
	const listening = (target: object) =>
		new Proxy(target, {
			get(t, key) {
				const v = Reflect.get(t, key);
				if (key !== 'query' && key !== 'exec') return typeof v === 'function' ? v.bind(t) : v;
				return (...args: unknown[]) => (sent.push(String(args[0])), v.apply(t, args));
			}
		});
	Object.assign(client, {
		query: (...a: unknown[]) => (sent.push(String(a[0])), query.apply(client, a)),
		transaction: (tx: (t: object) => unknown) =>
			transaction.call(client, (t: unknown) => tx(listening(t as object)))
	});
	try {
		await work();
	} finally {
		Object.assign(client, { query, transaction });
	}
	return sent;
}

describe('access', () => {
	it('needs a login, then comes back to the page', async () => {
		const code = 'a'.repeat(24);
		const to = (out: Outcome) => (out as { location: string }).location;
		expect(to(await run(friendsLoad, event(new Request('http://x/friends'))))).toBe(
			'/login?next=%2Ffriends'
		);
		expect(to(await view(null, 'ana'))).toBe('/login?next=%2Ffriends%2Fana');
		// The same for a real and an invented link, and without a name.
		expect(to(await link(null, code))).toBe(`/login?next=%2Ffriends%2Fadd%2F${code}`);
		const real = await codeOf(ana);
		expect(to(await link(null, real))).toBe(`/login?next=%2Ffriends%2Fadd%2F${real}`);
		expect(await run(boardLoad, event(new Request('http://x/leaderboards/friends')))).toEqual({
			kind: 'data',
			data: { board: null }
		});
		for (const name of Object.keys(friendsActions) as Name[]) {
			const out = await run(friendsActions[name], event(formRequest('http://x/friends', {})));
			expect(out, name).toMatchObject({ kind: 'redirect', status: 303 });
		}
	});

	it('refuses banned members everywhere', async () => {
		await setStatus(ana, 'banned');
		await again(ana);
		const refused = { kind: 'error', status: 403 };
		expect(await run(friendsLoad, event(new Request('http://x/friends'), ana.locals))).toEqual(
			refused
		);
		expect(await ask(ana, 'ben')).toEqual(refused);
		expect(await view(ana, 'ben')).toEqual(refused);
		const count = await countGET(event(new Request('http://x/'), ana.locals) as never);
		expect(count.status).toBe(403);
	});

	it('is never cached, also for errors and redirects', async () => {
		for (const [path, id] of [
			['/friends', '/friends'],
			// SvelteKit finds the route by the decoded path.
			['/%66riends', '/friends'],
			['/%66riends/ben', '/friends/[handle]'],
			['/friends/add/x', '/friends/add/[code]'],
			['/leaderboards/%66riends', '/leaderboards/friends'],
			['/api/friends/requests', '/api/friends/requests']
		]) {
			const url = new URL(`http://127.0.0.1${path}`);
			const res = await hooks({
				event: {
					request: new Request(url, { headers: { cookie: ana.cookieHeader } }),
					url,
					locals: {},
					cookies: { get: () => undefined, set: () => {}, delete: () => {}, getAll: () => [] },
					route: { id },
					isSubRequest: false
				} as never,
				resolve: async () => new Response('x', { status: 404 })
			});
			expect(res.headers.get('cache-control'), path).toBe('private, no-store');
		}
	});
});

describe('requests', () => {
	it('a request is accepted by the other side, and only by them', async () => {
		expect(await ask(ana, ' @BEN ')).toEqual(neutral);
		expect(await lists(ana)).toEqual([[], [], ['ben'], []]);
		expect(await lists(ben)).toEqual([['ana'], [], [], []]);
		const count = await countGET(event(new Request('http://x/'), ben.locals) as never);
		expect(await count.json()).toEqual({ count: 1 });

		expect((await act(ana, 'accept', { handle: 'ben' })).kind).toBe('fail');
		const eve = await join('eve');
		expect((await act(eve, 'accept', { handle: 'ana' })).kind).toBe('fail');
		expect((await act(eve, 'decline', { handle: 'ana' })).kind).toBe('fail');
		expect(await lists(ben)).toEqual([['ana'], [], [], []]);

		expect(said(await act(ben, 'accept', { handle: 'ana' })).message).toContain('now friends');
		expect(await lists(ana)).toEqual([[], ['ben'], [], []]);
		expect(await lists(ben)).toEqual([[], ['ana'], [], []]);
		expect(said(await ask(ana, 'ben')).error).toContain('already friends');
	});

	it('gives one answer for everything the sender must not know', async () => {
		const cat = await join('cat');
		const dan = await join('dan');
		const eli = await join('eli');
		const fay = await join('fay');
		const gia = await join('gia');
		const kid = await join('kid', { ageBracket: '13_17' });
		// ben takes it; cat blocked ana; dan declined; eli and kid: link only; fay banned; gia deleted.
		await ask(ana, 'cat');
		await act(cat, 'block', { handle: 'ana' });
		await ask(ana, 'dan');
		await act(dan, 'decline', { handle: 'ana' });
		await act(eli, 'acceptFrom', { accept: 'link' });
		await setStatus(fay, 'banned');
		await softDeleteAccount(db, gia.userId);

		const answers = new Set<string>();
		for (const to of ['ben', 'cat', 'dan', 'eli', 'kid', 'fay', 'gia', 'nobody_here']) {
			answers.add(JSON.stringify(await ask(ana, to)));
		}
		expect([...answers]).toEqual([JSON.stringify(neutral)]);
		// Members with a public profile all look the same under "sent"; the others have none there.
		expect((await lists(ana))[2].sort()).toEqual(['ben', 'cat', 'dan', 'eli', 'kid']);
		const sent = (await page(ana)).sent as Record<string, unknown>[];
		expect(new Set(sent.map((r) => Object.keys(r).sort().join()))).toEqual(
			new Set(['at,displayName,handle'])
		);
		// Only ben was really asked.
		for (const who of [cat, dan, eli, kid]) expect((await lists(who))[0]).toEqual([]);
		expect((await lists(ben))[0]).toEqual(['ana']);
		// Cancelling looks the same too.
		for (const to of ['ben', 'cat', 'dan', 'eli', 'kid']) {
			expect(said(await act(ana, 'cancel', { handle: to }))).toEqual({
				section: 'sent',
				message: 'Request cancelled.'
			});
		}
		expect((await lists(ben))[0]).toEqual([]);
	});

	it('uses as many database calls for a dropped request as for a delivered one', async () => {
		const cat = await join('cat');
		const eli = await join('eli');
		await ask(cat, 'ana');
		await ask(ana, 'cat'); // friends now
		await act(cat, 'block', { handle: 'ana' });
		await act(eli, 'acceptFrom', { accept: 'link' });
		await page(ben);
		const calls = async (to: string) =>
			(await statements(() => requestFriend(db, ana.locals.profile!, { handle: to }))).length;
		const delivered = await calls('ben');
		expect(delivered).toBeGreaterThan(5);
		expect(await calls('cat')).toBe(delivered);
		expect(await calls('eli')).toBe(delivered);
	});

	it('does not tell about a decline, and drops new requests for 30 days', async () => {
		await ask(ana, 'ben');
		await act(ben, 'decline', { handle: 'ana' });
		expect(await lists(ana)).toEqual([[], [], ['ben'], []]);
		expect(await lists(ben)).toEqual([[], [], [], []]);

		// Neither asking again nor cancelling first gets around it.
		await act(ana, 'cancel', { handle: 'ben' });
		expect(await ask(ana, 'ben')).toEqual(neutral);
		expect((await lists(ben))[0]).toEqual([]);
		// Nor the friend link.
		expect(await askByLink(ana, await codeOf(ben))).toEqual({
			kind: 'data',
			data: { message: NEUTRAL }
		});
		expect((await lists(ben))[0]).toEqual([]);

		const me = ana.locals.profile!;
		const at = (days: number) => ({ now: new Date(Date.now() + days * DAY) });
		await requestFriend(db, me, { handle: 'ben' }, at(REQUEST_DAYS - 1));
		expect((await lists(ben))[0]).toEqual([]);
		await requestFriend(db, me, { handle: 'ben' }, at(REQUEST_DAYS + 1));
		expect((await lists(ben))[0]).toEqual(['ana']);
	});

	it('every request ends 30 days after it was sent, whatever became of it', async () => {
		const cat = await join('cat');
		const dan = await join('dan');
		const eli = await join('eli');
		const fay = await join('fay');
		await befriend(ana, fay);
		await act(eli, 'acceptFrom', { accept: 'link' });
		for (const to of ['ben', 'cat', 'dan', 'eli']) await ask(ana, to);
		const now = Date.now();
		await act(cat, 'decline', { handle: 'ana' });
		await act(dan, 'block', { handle: 'ana' });

		await purge(db, new Date(now + REQUEST_DAYS * DAY - 60_000));
		expect((await lists(ana))[2].sort()).toEqual(['ben', 'cat', 'dan', 'eli']);
		expect((await lists(ben))[0]).toEqual(['ana']);
		expect(await pairs()).toHaveLength(3);
		await purge(db, new Date(now + REQUEST_DAYS * DAY + 1000));
		expect(await lists(ana)).toEqual([[], ['fay'], [], []]);
		expect((await lists(ben))[0]).toEqual([]);
		expect((await pairs()).map((r) => r.status)).toEqual(['accepted']);
		// Over is over: the other side now starts with a request of their own.
		expect(await ask(ben, 'ana')).toEqual(neutral);
	});

	it('a late decline keeps the sender out for 30 days too, without showing it', async () => {
		const me = ana.locals.profile!;
		const now = Date.now();
		const at = (days: number) => ({ now: new Date(now + days * DAY) });
		await requestFriend(db, me, { handle: 'ben' }, at(0));
		await declineRequest(db, ben.locals.profile!, 'ana', at(29));
		await purge(db, at(30.5).now);
		expect((await lists(ana))[2]).toEqual([]);
		expect((await pairs()).map((r) => r.status)).toEqual(['declined']);

		expect(await requestFriend(db, me, { handle: 'ben' }, at(31))).toEqual({
			ok: true,
			message: NEUTRAL
		});
		expect((await lists(ana))[2]).toEqual(['ben']);
		expect((await lists(ben))[0]).toEqual([]);
		await purge(db, at(58.9).now);
		expect(await pairs()).toHaveLength(1);
		await purge(db, at(59.1).now);
		expect(await pairs()).toEqual([]);
		await requestFriend(db, me, { handle: 'ben' }, at(60));
		expect((await lists(ben))[0]).toEqual(['ana']);
	});

	it('always changes friendships before the list of sent requests', async () => {
		const works = [
			() => ask(ana, 'ben'),
			() => act(ana, 'cancel', { handle: 'ben' }),
			() => ask(ana, 'ben'),
			() => act(ben, 'accept', { handle: 'ana' }),
			() => act(ana, 'block', { handle: 'ben' }),
			() => expireRequests(db, new Date())
		];
		for (const [i, work] of works.entries()) {
			const order = (await statements(work)).flatMap(
				(q) =>
					/^\s*(?:insert into|delete from|update) "(friend(?:ships|_requests_sent))"/i.exec(
						q
					)?.[1] ?? []
			);
			expect(order.length, `${i}`).toBeGreaterThan(1);
			expect(order.join(), `${i}`).toMatch(/^(friendships,friend_requests_sent,?)+$/);
		}
	});

	it('a request that gets through later still ends together with the entry of its sender', async () => {
		const me = ana.locals.profile!;
		const now = Date.now();
		const at = (days: number) => ({ now: new Date(now + days * DAY) });
		await requestFriend(db, me, { handle: 'ben' }, at(0));
		await act(ben, 'decline', { handle: 'ana' });
		await act(ana, 'cancel', { handle: 'ben' });
		await requestFriend(db, me, { handle: 'ben' }, at(10));
		expect((await lists(ben))[0]).toEqual([]);
		await requestFriend(db, me, { handle: 'ben' }, at(31));
		expect((await lists(ben))[0]).toEqual(['ana']);
		const [sent] = await db.select().from(schema.friendRequestsSent);
		expect((await pairs())[0].requestedAt).toEqual(sent.createdAt);
		await purge(db, at(39).now);
		expect((await lists(ana))[2]).toEqual(['ben']);
		await purge(db, at(41).now);
		expect((await lists(ana))[2]).toEqual([]);
		expect(await pairs()).toEqual([]);
	});

	it('lets the member who declined ask, which makes them friends', async () => {
		await ask(ana, 'ben');
		await act(ben, 'decline', { handle: 'ana' });
		expect(said(await ask(ben, 'ana')).message).toContain('now friends');
		expect((await lists(ana))[1]).toEqual(['ben']);
	});

	it('crossing requests make friends, also at the same moment', async () => {
		await ask(ana, 'ben');
		expect(said(await ask(ben, 'ana')).message).toBe('You and @ana are now friends.');
		expect(await lists(ana)).toEqual([[], ['ben'], [], []]);

		const cat = await join('cat');
		const dan = await join('dan');
		const both = await Promise.all([ask(cat, 'dan'), ask(dan, 'cat')]);
		expect(both.map((o) => o.kind)).toEqual(['data', 'data']);
		expect(await lists(cat)).toEqual([[], ['dan'], [], []]);
		expect(await lists(dan)).toEqual([[], ['cat'], [], []]);
		expect(await pairs()).toHaveLength(2);

		// Accept and cancel at once: one of them wins, nothing is left half done.
		const eve = await join('eve');
		await ask(eve, 'ana');
		await Promise.all([
			act(ana, 'accept', { handle: 'eve' }),
			act(eve, 'cancel', { handle: 'ana' })
		]);
		const friends = (await lists(eve))[1].length;
		expect(await lists(eve)).toEqual([[], friends ? ['ana'] : [], [], []]);
		expect((await lists(ana))[0]).toEqual([]);
	});

	it('a crossing request does not show that the first one was dropped', async () => {
		await act(ben, 'acceptFrom', { accept: 'link' });
		await ask(ana, 'ben');
		expect((await lists(ben))[0]).toEqual([]);
		expect(said(await ask(ben, 'ana')).message).toContain('now friends');
	});

	it('refuses a wrong handle, yourself, and members who are limited', async () => {
		for (const handle of ['', 'ab', 'a b c', '%', 'ben%', "x' or 1=1", 'a'.repeat(21)]) {
			expect(await ask(ana, handle), handle).toMatchObject({ kind: 'fail', status: 400 });
		}
		expect(said(await ask(ana, 'ana')).error).toContain('That is you');
		await ask(ben, 'ana');
		await setStatus(ana, 'limited');
		await again(ana);
		expect(await ask(ana, 'ben')).toMatchObject({ kind: 'fail', status: 403 });
		expect(await askByLink(ana, await codeOf(ben))).toMatchObject({ kind: 'fail', status: 403 });
		expect((await lists(ben))[0]).toEqual([]);
		// They may still answer one.
		expect((await act(ana, 'accept', { handle: 'ben' })).kind).toBe('data');
	});

	it('allows 20 a day, counting every try', async () => {
		for (let i = 0; i < REQUESTS_PER_DAY; i++) {
			expect(await ask(ana, `nobody_${i}`)).toEqual(neutral);
		}
		expect(await ask(ana, 'ben')).toMatchObject({ kind: 'fail', status: 429 });
		expect(await askByLink(ana, await codeOf(ben))).toMatchObject({ kind: 'fail', status: 429 });
		expect((await lists(ben))[0]).toEqual([]);
	});

	it('allows 50 open requests, whoever the next one is for', async () => {
		const ids = await crowd(MAX_SENT);
		await db
			.insert(schema.friendRequestsSent)
			.values(ids.map((targetId) => ({ senderId: ana.userId, targetId })));
		const full = await ask(ana, 'ben');
		expect(full).toMatchObject({ kind: 'fail', status: 409 });
		expect(await ask(ana, 'nobody_here')).toEqual({
			...full,
			data: { ...said(full), handle: 'nobody_here' }
		});
		await act(ana, 'cancel', { handle: ids[0] });
		expect(await ask(ana, 'ben')).toEqual(neutral);
	});

	it('allows 200 friends, on both sides', async () => {
		const ids = await crowd(MAX_FRIENDS);
		await ask(ben, 'ana');
		const cat = await join('cat');
		await ask(ana, 'cat');
		await db.insert(schema.friendships).values(
			ids.map((id) => ({
				...(id < ana.userId ? { userA: id, userB: ana.userId } : { userA: ana.userId, userB: id }),
				requester: id,
				status: 'accepted' as const
			}))
		);
		expect(await act(ana, 'accept', { handle: 'ben' })).toMatchObject({
			kind: 'fail',
			status: 409
		});
		expect(await ask(ana, 'ben')).toMatchObject({ kind: 'fail', status: 409 });
		expect(await act(cat, 'accept', { handle: 'ana' })).toMatchObject({
			kind: 'fail',
			status: 409
		});
		// A full member is not given away to someone who asks.
		expect(await ask(cat, 'ana')).toEqual(neutral);
		// Someone they cannot see and so not remove does not count.
		await db
			.update(schema.profiles)
			.set({ status: 'banned' })
			.where(eq(schema.profiles.userId, ids[0]));
		expect((await act(ana, 'accept', { handle: 'ben' })).kind).toBe('data');
		expect((await act(cat, 'accept', { handle: 'ana' })).kind).toBe('fail');
	});
});

describe('friend link', () => {
	it('shows who it is, changes nothing by itself, and skips the handle setting', async () => {
		const kid = await join('kid', { ageBracket: '13_17', displayName: 'Kid' });
		const code = await codeOf(kid);
		expect(code).toMatch(/^[A-Za-z0-9_-]{24}$/);
		expect(await link(ana, code)).toEqual({
			kind: 'data',
			data: { owner: { handle: 'kid', displayName: 'Kid' }, self: false }
		});
		expect(await pairs()).toEqual([]);
		expect(await askByLink(ana, code)).toEqual({ kind: 'data', data: { message: NEUTRAL } });
		expect((await lists(kid))[0]).toEqual(['ana']);
		expect(await link(kid, code)).toMatchObject({ data: { self: true } });
	});

	it('stops working after a reset, and for members who are gone', async () => {
		const old = await codeOf(ben);
		await act(ben, 'resetLink');
		const code = await codeOf(ben);
		expect(code).not.toBe(old);
		for (const dead of [old, 'x'.repeat(24), 'short', "' or 1=1 --"]) {
			expect(await link(ana, dead), dead).toEqual(NOT_FOUND);
			expect(await askByLink(ana, dead), dead).toEqual(NOT_FOUND);
		}
		expect((await link(ana, code)).kind).toBe('data');
		await setStatus(ben, 'banned');
		expect(await link(ana, code)).toEqual(NOT_FOUND);
		await setStatus(ben, 'active');
		await softDeleteAccount(db, ben.userId);
		expect(await link(ana, code)).toEqual(NOT_FOUND);
		expect(await askByLink(ana, code)).toEqual(NOT_FOUND);
	});

	it('looks the same to someone the owner blocked', async () => {
		await befriend(ana, ben);
		await act(ben, 'block', { handle: 'ana' });
		const code = await codeOf(ben);
		expect(await link(ana, code)).toMatchObject({ kind: 'data', data: { self: false } });
		expect(await askByLink(ana, code)).toEqual({ kind: 'data', data: { message: NEUTRAL } });
		expect((await lists(ben))[0]).toEqual([]);
	});
});

describe('settings', () => {
	it('start with nothing shared; minors take requests by link only', async () => {
		const kid = await join('kid', { ageBracket: '13_17' });
		const off = { bests: false, activity: false, solves: false };
		expect(await page(ana)).toMatchObject({ accept: 'handle', sharing: off, askSharing: false });
		expect(await page(kid)).toMatchObject({ accept: 'link', sharing: off, askSharing: false });
		await ask(ana, 'kid');
		expect((await lists(kid))[0]).toEqual([]);
		// Also before the minor ever opened Friends.
		const teen = await join('teen', { ageBracket: '13_17' });
		await ask(ana, 'teen');
		expect((await lists(teen))[0]).toEqual([]);
		await act(kid, 'acceptFrom', { accept: 'handle' });
		await ask(ben, 'kid');
		expect((await lists(kid))[0]).toEqual(['ben']);
		expect((await act(kid, 'acceptFrom', { accept: 'everyone' })).kind).toBe('fail');
	});

	it('asks both sides once what to share, and accepts "nothing"', async () => {
		await befriend(ana, ben);
		expect((await page(ana)).askSharing).toBe(true);
		expect((await page(ben)).askSharing).toBe(true);
		await act(ana, 'sharing');
		expect(await page(ana)).toMatchObject({
			askSharing: false,
			sharing: { bests: false, activity: false, solves: false }
		});
		await act(ben, 'sharing', { bests: 'on' });
		expect(await page(ben)).toMatchObject({ askSharing: false, sharing: { bests: true } });
	});

	it('are written to the audit log without names', async () => {
		await befriend(ana, ben);
		await act(ana, 'sharing', { bests: 'on', solves: 'on' });
		await act(ana, 'resetLink');
		await act(ana, 'block', { handle: 'ben' });
		await act(ana, 'unblock', { handle: 'ben' });
		const rows = await db
			.select({ action: schema.auditLog.action, target: schema.auditLog.target })
			.from(schema.auditLog)
			.where(eq(schema.auditLog.actorId, ana.userId));
		const user = `user:${ben.userId}`;
		expect(rows).toEqual([
			{ action: 'friend.request', target: user },
			{ action: 'friend.sharing', target: 'bests,solves' },
			{ action: 'friend.link_reset', target: null },
			{ action: 'friend.block', target: user },
			{ action: 'friend.unblock', target: user }
		]);
	});
});

interface View {
	bests: { eventId: string; single: number; ao5: number | null }[] | null;
	activity: { solvesThisWeek: number; newBests: { eventId: string; kinds: string[] }[] } | null;
	solves: {
		event: string;
		events: { id: string }[];
		rows: { timeMs: number; date: string }[];
	} | null;
}

const friendOf = (out: Outcome) => (out as { data: { friend: View } }).data.friend;

/** Yesterday's solves, as today's are not shown. */
async function syncFor(who: Login, solves: Record<string, unknown>[]) {
	const rows = solves.map((over) => {
		const s = solve();
		return { ...s, createdAt: s.createdAt - DAY, ...over };
	});
	const res = await syncSolves(db, who.userId, rows as never);
	expect(res.ok).toBe(true);
}

describe('what a friend sees', () => {
	const share = (who: Login, ...what: string[]) =>
		act(who, 'sharing', Object.fromEntries(what.map((w) => [w, 'on'])));

	beforeEach(async () => {
		await syncFor(ben, [
			{ timeMs: 11_000 },
			{ timeMs: 9_000, penalty: 'plus2' },
			{ timeMs: 1_000, penalty: 'dnf' },
			{ timeMs: 12_000 },
			{ timeMs: 13_000, scramble: 'meet me at the mall' }
		]);
		await syncFor(ben, [{ timeMs: 4_000, eventId: '222' }]);
	});

	it('is exactly what is turned on, checked at every request', async () => {
		await befriend(ana, ben);
		const nothing = {
			handle: 'ben',
			displayName: 'Ben',
			initials: 'B',
			bests: null,
			activity: null,
			solves: null
		};
		expect(await view(ana, 'ben')).toEqual({ kind: 'data', data: { friend: nothing } });

		await share(ben, 'bests');
		let f = friendOf(await view(ana, 'BEN'));
		expect(f).toMatchObject({ activity: null, solves: null });
		expect(f.bests).toEqual([
			{ eventId: '333', eventName: '3x3x3 Cube', single: 11_000, ao5: 12_000, ao12: null },
			{ eventId: '222', eventName: '2x2x2 Cube', single: 4_000, ao5: null, ao12: null }
		]);

		await share(ben, 'activity');
		f = friendOf(await view(ana, 'ben'));
		expect(f).toMatchObject({ bests: null, solves: null });
		expect(f.activity).toEqual({
			solvesThisWeek: 6,
			newBests: [
				{ eventId: '333', eventName: '3x3x3 Cube', kinds: ['single', 'ao5'] },
				{ eventId: '222', eventName: '2x2x2 Cube', kinds: ['single'] }
			]
		});

		await share(ben, 'solves');
		f = friendOf(await view(ana, 'ben', '?event=222'));
		expect(f).toMatchObject({ bests: null, activity: null });
		expect(f.solves).toMatchObject({ event: '222', rows: [{ timeMs: 4_000 }] });
		f = friendOf(await view(ana, 'ben', "?event=' or 1=1"));
		expect(f.solves!.event).toBe('333');
		expect(f.solves!.rows.map((r) => r.timeMs)).toEqual([13_000, 12_000, 1_000, 9_000, 11_000]);
		// A day without the time. No scramble: a synced one can be any text.
		expect(Object.keys(f.solves!.rows[0]).sort()).toEqual(['date', 'penalty', 'timeMs']);
		expect(JSON.stringify(f)).not.toMatch(/mall|scramble|R U/);
		expect(f.solves!.rows[0].date).toMatch(/^\d{4}-\d\d-\d\d$/);

		await share(ben);
		expect(await view(ana, 'ben')).toEqual({ kind: 'data', data: { friend: nothing } });
	});

	it('never holds account details', async () => {
		await befriend(ana, ben);
		await db
			.update(schema.profiles)
			.set({ psgcCode: '072217000', showSchool: true })
			.where(eq(schema.profiles.userId, ben.userId));
		await share(ben, 'bests', 'activity', 'solves');
		await share(ana, 'bests');
		await db.update(schema.solves).set({ comment: 'Only mine' });
		const board = await run(
			boardLoad,
			event(new Request('http://x/leaderboards/friends'), ana.locals)
		);
		const text = JSON.stringify([await view(ana, 'ben'), await page(ana), board]);
		expect(text).toContain('Ben');
		for (const secret of [ben.userId, 'ben@test.invalid', 'Real ben', '18_plus', 'Cebu', '0722']) {
			expect(text, secret).not.toContain(secret);
		}
		expect(text).not.toMatch(/Only mine|comment/i);
		expect(text).not.toMatch(/psgc|school|ageBracket|updatedAt|syncedAt|createdAt/i);
	});

	it('never shows what a friend did today, by the days of Manila', async () => {
		const cat = await join('cat');
		await befriend(ana, cat);
		await share(cat, 'activity', 'solves');
		// 11 June 2026, 00:00 in Manila.
		const midnight = Date.UTC(2026, 5, 10, 16);
		const add = (createdAt: number, timeMs: number, eventId = '333') =>
			syncFor(cat, [{ createdAt, timeMs, eventId }]);
		await add(midnight - 10 * DAY, 10_000);
		await add(midnight - 1, 9_000);
		const at = async (now: number) => {
			const f = (await friendView(db, ana.userId, 'cat', null, new Date(now)))!;
			return {
				week: f.activity!.solvesThisWeek,
				bests: f.activity!.newBests.map((n) => [n.eventId, ...n.kinds]),
				solves: f.solves!.rows.map((r) => [r.timeMs, r.date]),
				events: f.solves!.events.map((e) => e.id)
			};
		};
		const old = [10_000, '2026-06-01'];
		const lastDay = {
			week: 0,
			bests: [['333', 'single']],
			solves: [old],
			events: ['333']
		};
		expect(await at(midnight - 1)).toEqual(lastDay);
		const today = {
			week: 1,
			bests: [['333', 'single']],
			solves: [[9_000, '2026-06-10'], old],
			events: ['333']
		};
		expect(await at(midnight)).toEqual(today);

		// A new best and a first solve of another event change nothing until the day is over.
		await add(midnight, 8_000);
		await add(midnight + 60_000, 3_000, '222');
		expect(await at(midnight + 120_000)).toEqual(today);
		expect(await at(midnight + DAY - 1)).toEqual(today);
		expect(await at(midnight + DAY)).toEqual({
			week: 3,
			bests: [
				['333', 'single'],
				['222', 'single']
			],
			solves: [[8_000, '2026-06-11'], [9_000, '2026-06-10'], old],
			events: ['333', '222']
		});
		expect(startOfToday(new Date(midnight - 1))).toEqual(new Date(midnight - DAY));
		expect(startOfToday(new Date(midnight))).toEqual(new Date(midnight));
	});

	describe('with a new best today', () => {
		const midnight = Date.UTC(2026, 5, 10, 16);
		const now = new Date(midnight + 60_000);
		const isLoad = (q: string) => /"practice_sessions"/.test(q);
		const activity = async (who: Login) =>
			(await friendView(db, who.userId, 'ben', null, now))!.activity!.newBests.map(
				(n) => n.eventId
			);

		beforeEach(async () => {
			await befriend(ana, ben);
			await share(ben, 'activity');
			for (const eventId of ['333', '222', '444']) {
				await syncFor(ben, [{ eventId, createdAt: midnight - DAY, timeMs: 3_000 }]);
				await syncFor(ben, [{ eventId, createdAt: midnight, timeMs: 500 }]);
			}
		});

		it('30 views at once read the solves of each event once, one at a time', async () => {
			let open = 0;
			let most = 0;
			const watched = new Proxy(db, {
				get(t, key) {
					if (key !== 'transaction') return Reflect.get(t, key);
					return async (work: never) => {
						most = Math.max(most, ++open);
						return t.transaction(work).finally(() => open--);
					};
				}
			});
			let views: PromiseSettledResult<unknown>[] = [];
			const sql = await statements(async () => {
				views = await Promise.allSettled(
					Array.from({ length: 30 }, () => friendView(watched, ana.userId, 'ben', null, now))
				);
			});
			expect(sql.filter(isLoad)).toHaveLength(3);
			expect(most).toBe(1);
			const refused = views.flatMap((v) => (v.status === 'rejected' ? [v.reason] : []));
			expect(refused).toHaveLength(25);
			expect(refused.every((e) => e instanceof MemberBusy)).toBe(true);
			expect(await activity(ana)).toEqual(['333', '222', '444']);
		});

		it('remembers them for every friend until the solves or the day change', async () => {
			const cat = await join('cat');
			await befriend(cat, ben);
			const loads = async (work: () => Promise<unknown>) =>
				(await statements(work)).filter(isLoad).length;
			expect(await loads(() => Promise.all([activity(ana), activity(cat)]))).toBe(3);
			expect(await loads(() => activity(cat))).toBe(0);

			// Only the event that changed: its solve of yesterday is gone.
			const [old] = await db
				.select({ id: schema.solves.clientId })
				.from(schema.solves)
				.where(and(eq(schema.solves.eventId, '222'), eq(schema.solves.timeMs, 3_000)));
			await deleteSolves(db, ben.userId, [old.id]);
			expect(await loads(() => activity(ana))).toBe(1);
			expect(await activity(ana)).toEqual(['333', '444']);
			const tomorrow = new Date(now.getTime() + DAY);
			const next = await friendView(db, ana.userId, 'ben', null, tomorrow);
			expect(next!.activity!.newBests).toHaveLength(3);
		});

		it('never remembers who may look', async () => {
			expect(await activity(ana)).toHaveLength(3);
			await share(ben);
			expect((await friendView(db, ana.userId, 'ben', null, now))!.activity).toBeNull();
			await share(ben, 'activity');
			expect(await activity(ana)).toHaveLength(3);
			await act(ben, 'unfriend', { handle: 'ana' });
			expect(await friendView(db, ana.userId, 'ben', null, now)).toBeNull();
			await befriend(ana, ben);
			expect(await activity(ana)).toHaveLength(3);
			await act(ben, 'block', { handle: 'ana' });
			expect(await friendView(db, ana.userId, 'ben', null, now)).toBeNull();
		});

		it('answers with a page when it is too busy, and works again after', async () => {
			// The page uses the clock, so a best of the real today.
			await syncFor(ben, [{ createdAt: Date.now(), timeMs: 400 }]);
			const all = await Promise.all(Array.from({ length: 30 }, () => view(ana, 'ben')));
			const busy = all.filter((o) => o.kind === 'error');
			expect(busy).toHaveLength(25);
			expect(new Set(busy.map((o) => (o as { status: number }).status))).toEqual(new Set([429]));
			expect((await view(ana, 'ben')).kind).toBe('data');
		});

		it('remembers a limited number', async () => {
			const ids = await crowd(70);
			const events = await db.select({ id: schema.events.id }).from(schema.events);
			await db.insert(schema.friendSettings).values(
				ids.map((userId) => ({
					userId,
					shareActivity: true,
					acceptRequests: 'handle' as const,
					friendCode: userId
				}))
			);
			await db.insert(schema.friendships).values(
				ids.map((id) => ({
					...(id < ana.userId
						? { userA: id, userB: ana.userId }
						: { userA: ana.userId, userB: id }),
					requester: id,
					status: 'accepted' as const
				}))
			);
			await db
				.insert(schema.memberBests)
				.values(
					ids.flatMap((userId) =>
						events.map((e) => ({ userId, eventId: e.id, singleMs: 1, singleAt: now }))
					)
				);
			expect(ids.length * events.length).toBeGreaterThan(1000);
			for (const id of ids) await friendView(db, ana.userId, id, null, now);
			expect(_pastBestsCount()).toBe(1000);
		});
	});

	it('shows only the latest 100 solves', async () => {
		await befriend(ana, ben);
		await share(ben, 'solves');
		for (let i = 0; i < 2; i++) {
			await syncFor(
				ben,
				Array.from({ length: 60 }, (_, j) => ({
					eventId: 'skewb',
					createdAt: Date.now() - 2 * DAY + (i * 60 + j) * 2000
				}))
			);
		}
		expect(friendOf(await view(ana, 'ben', '?event=skewb')).solves!.rows).toHaveLength(100);
	});

	it('is the same 404 for everyone who is not a friend now', async () => {
		const strangers = async (why: string) => {
			expect(await view(ana, 'ben'), why).toEqual(NOT_FOUND);
			expect(await view(ana, 'nobody_here'), why).toEqual(NOT_FOUND);
			const board = await friendsBoard(db, ana.userId, { event: '333', type: 'single' });
			expect(handles(board.rows), why).toEqual([]);
		};
		await share(ben, 'bests', 'activity', 'solves');
		await strangers('no request');
		await ask(ana, 'ben');
		await strangers('pending');
		await act(ben, 'decline', { handle: 'ana' });
		await strangers('declined');
		await ask(ben, 'ana');
		expect((await view(ana, 'ben')).kind).toBe('data');

		await act(ana, 'unfriend', { handle: 'ben' });
		await strangers('unfriended by me');
		await befriend(ana, ben);
		await act(ben, 'unfriend', { handle: 'ana' });
		await strangers('unfriended by them');

		await befriend(ana, ben);
		await act(ben, 'block', { handle: 'ana' });
		await strangers('blocked by them');
		await act(ben, 'unblock', { handle: 'ana' });
		await strangers('unblocked');
		await befriend(ana, ben);
		await act(ana, 'block', { handle: 'ben' });
		await strangers('blocked by me');
		await act(ana, 'unblock', { handle: 'ben' });
		await befriend(ana, ben);

		await setStatus(ben, 'banned');
		await strangers('banned');
		await setStatus(ben, 'limited');
		expect((await view(ana, 'ben')).kind).toBe('data');
		await softDeleteAccount(db, ben.userId);
		await strangers('pending deletion');
		await restoreAccount(db, ben.userId);
		expect((await view(ana, 'ben')).kind).toBe('data');
	});

	it('is no way in for a friend of a friend, or for yourself', async () => {
		const eve = await join('eve');
		await befriend(ana, ben);
		await befriend(ana, eve);
		await share(ben, 'bests', 'activity', 'solves');
		expect(await view(eve, 'ben')).toEqual(NOT_FOUND);
		expect(await friendView(db, eve.userId, 'ben')).toBeNull();
		expect(await view(ben, 'ben')).toEqual(NOT_FOUND);
	});

	it('ranks me and the friends who share', async () => {
		const cat = await join('cat', { displayName: 'Cat' });
		const eve = await join('eve');
		await befriend(ana, ben);
		await befriend(ana, cat);
		await syncFor(cat, [{ timeMs: 11_000 }]);
		await syncFor(eve, [{ timeMs: 5_000 }]);
		const mine = [solve({ timeMs: 20_000 })];
		await syncSolves(db, ana.userId, mine as never);
		await share(eve, 'bests');
		const board = async (type: 'single' | 'ao5' = 'single') =>
			(await friendsBoard(db, ana.userId, { event: '333', type })).rows.map((r) => [
				r.rank,
				r.handle,
				r.value,
				r.me
			]);
		expect(await board()).toEqual([[1, 'ana', 20_000, true]]);
		await share(ben, 'bests');
		await share(cat, 'activity', 'solves');
		expect(await board()).toEqual([
			[1, 'ben', 11_000, false],
			[2, 'ana', 20_000, true]
		]);
		await share(cat, 'bests');
		expect(await board()).toEqual([
			[1, 'ben', 11_000, false],
			[1, 'cat', 11_000, false],
			[3, 'ana', 20_000, true]
		]);
		expect(await board('ao5')).toEqual([[1, 'ben', 12_000, false]]);
		await deleteSolves(db, ana.userId, [mine[0].clientId]);
		expect((await board()).map((r) => r[1])).toEqual(['ben', 'cat']);

		const load = (q: string) =>
			run(boardLoad, event(new Request(`http://x/leaderboards/friends?${q}`), ana.locals));
		expect(await load('event=nope&type=x')).toMatchObject({
			data: { board: { query: { event: '333', type: 'single' }, friends: 2 } }
		});
		expect(await load('event=222&type=average')).toMatchObject({
			data: { board: { query: { event: '222', type: 'ao5' } } }
		});
	});
});

describe('unfriend and block', () => {
	it('blocking ends a friendship or request without telling the other side', async () => {
		await ask(ana, 'ben');
		await act(ben, 'block', { handle: 'ana' });
		expect(await lists(ben)).toEqual([[], [], [], ['ana']]);
		expect(await lists(ana)).toEqual([[], [], ['ben'], []]);
		expect(await pairs()).toEqual([]);
		expect(said(await ask(ben, 'ana')).error).toContain('You blocked @ana');
		expect(await ask(ana, 'ben')).toEqual(neutral);

		// Unblocking brings nothing back.
		await act(ben, 'unblock', { handle: 'ana' });
		expect(await lists(ben)).toEqual([[], [], [], []]);
		await ask(ana, 'ben');
		expect((await lists(ben))[0]).toEqual(['ana']);
	});

	it('works for any exact handle, with one answer whether that member exists or not', async () => {
		const eve = await join('eve');
		const fay = await join('fay');
		await setStatus(fay, 'banned');
		const answer = (handle: string) => ({
			kind: 'data',
			data: {
				section: 'blockHandle',
				message: `If @${handle} is a member, they are blocked now. They are not told.`
			}
		});
		for (const handle of ['eve', 'fay', 'nobody_here']) {
			expect(await act(ana, 'blockHandle', { handle: `@${handle}` })).toEqual(answer(handle));
		}
		expect((await lists(ana))[3]).toEqual(['eve']);
		await ask(eve, 'ana');
		expect((await lists(ana))[0]).toEqual([]);
		// Blocked while banned, so also when they are back.
		await setStatus(fay, 'active');
		await again(fay);
		await ask(fay, 'ana');
		expect((await lists(ana))[0]).toEqual([]);
		expect((await lists(ana))[3]).toEqual(['eve', 'fay']);

		expect(said(await act(ana, 'blockHandle', { handle: 'ana' })).error).toContain('That is you');
		expect((await act(ana, 'blockHandle', { handle: 'no!' })).kind).toBe('fail');
	});

	it('takes the same statements and the same limits for a handle nobody has', async () => {
		const fay = await join('fay');
		const gia = await join('gia');
		await setStatus(fay, 'banned');
		await softDeleteAccount(db, gia.userId);
		const who = ['ben', 'fay', 'gia', 'nobody_here'];
		const counts: string[][] = [];
		for (const handle of who) {
			const sql = await statements(() => act(ana, 'blockHandle', { handle }));
			counts.push(sql.filter((q) => !/^(begin|commit)$/i.test(q)));
		}
		expect(counts[0].length).toBeGreaterThan(5);
		for (const c of counts) expect(c).toEqual(counts[0]);
		expect(await db.$count(schema.blocks)).toBe(3);

		_resetRateLimits();
		for (const handle of who) {
			const burst = await Promise.all(
				Array.from({ length: 10 }, () => act(ana, 'blockHandle', { handle }))
			);
			expect(burst.map((o) => o.kind)).toEqual([
				...Array(5).fill('data'),
				...Array(5).fill('fail')
			]);
			expect(said(burst[9])).toMatchObject({ error: 'That did not work. Try again in a moment.' });
		}
	});

	it('the other actions only work on members from my own lists', async () => {
		await join('eve');
		await ask(ana, 'ben');
		for (const [name, handle] of [
			['unblock', 'eve'],
			['unfriend', 'ben'],
			['cancel', 'eve'],
			['decline', 'ben'],
			['accept', 'ana'],
			['accept', 'nobody_here']
		] as const) {
			expect(await act(ana, name, { handle }), `${name} ${handle}`).toMatchObject({
				kind: 'fail',
				status: 404
			});
		}
		expect(await lists(ana)).toEqual([[], [], ['ben'], []]);
		expect(await db.$count(schema.blocks)).toBe(0);
	});
});

describe('account duties', () => {
	async function download(who: Login) {
		const res = (await exportGET(
			event(new Request('http://x/me/data/export.json'), who.locals) as never
		)) as Response;
		return res.text();
	}

	it('exports friends by handle, without what others did in secret', async () => {
		const cat = await join('cat');
		const dan = await join('dan');
		const eve = await join('eve');
		await befriend(ana, ben);
		await ask(eve, 'ana');
		for (const [who, name] of [
			[cat, 'decline'],
			[dan, 'block']
		] as const) {
			await ask(ana, who.locals.profile!.handle);
			await act(who, name, { handle: 'ana' });
		}
		await act(ana, 'sharing', { bests: 'on' });
		await syncFor(ana, [{}]);
		const text = await download(ana);
		const data = JSON.parse(text);
		expect(data.friendSettings).toMatchObject({ shareBests: true, acceptRequests: 'handle' });
		expect(handles(data.friends)).toEqual(['ben']);
		expect(handles(data.friendRequestsReceived)).toEqual(['eve']);
		expect(handles(data.friendRequestsSent).sort()).toEqual(['cat', 'dan']);
		expect(data.blocked).toEqual([]);
		expect(data.memberBests).toHaveLength(1);
		expect(text).not.toMatch(/declined/);
		for (const who of [ben, cat, dan, eve]) expect(text).not.toContain(who.userId);
		expect(text).not.toMatch(/Real (ben|cat|dan|eve)/);

		const theirs = JSON.parse(await download(dan));
		expect(handles(theirs.blocked)).toEqual(['ana']);
	});

	it('hides a member pending deletion everywhere, and a restore brings friends back', async () => {
		const cat = await join('cat');
		await befriend(ana, ben);
		await ask(cat, 'ben');
		await ask(ana, 'cat');
		await softDeleteAccount(db, ana.userId);
		expect(await lists(ben)).toEqual([['cat'], [], [], []]);
		expect(await lists(cat)).toEqual([[], [], ['ben'], []]);
		expect(await listReceived(db, cat.userId)).toEqual([]);
		await restoreAccount(db, ana.userId);
		expect(await lists(ben)).toEqual([['cat'], ['ana'], [], []]);
		expect((await lists(cat))[0]).toEqual(['ana']);
	});

	it('purges every row of a deleted account, and old declined requests', async () => {
		const cat = await join('cat');
		const dan = await join('dan');
		await befriend(ana, ben);
		await ask(ana, 'cat');
		await ask(dan, 'ana');
		await act(ana, 'block', { handle: 'dan' });
		await page(ana);
		await syncFor(ana, [{}]);
		await ask(cat, 'ben');
		await act(ben, 'decline', { handle: 'cat' });

		await purge(db);
		expect(await pairs()).toHaveLength(3);
		await softDeleteAccount(db, ana.userId);
		await purge(db, new Date(Date.now() + 8 * DAY));
		for (const [table, columns] of [
			['friendships', ['user_a', 'user_b', 'requester']],
			['friend_requests_sent', ['sender_id', 'target_id']],
			['blocks', ['blocker_id', 'blocked_id']],
			['friend_settings', ['user_id']],
			['member_bests', ['user_id']]
		] as const) {
			for (const c of columns) expect(await countWhere(db, table, c, ana.userId), table).toBe(0);
		}
		expect((await pairs()).map((r) => r.status)).toEqual(['declined']);
		await purge(db, new Date(Date.now() + (REQUEST_DAYS + 1) * DAY));
		expect(await pairs()).toEqual([]);
		expect(
			await db.$count(
				schema.friendRequestsSent,
				and(eq(schema.friendRequestsSent.senderId, cat.userId))
			)
		).toBe(0);
	});
});

it('limits how often the other actions run', async () => {
	_resetRateLimits();
	let last: Outcome | undefined;
	for (let i = 0; i < 61; i++) last = await act(ana, 'cancel', { handle: 'ben' });
	expect(last).toMatchObject({ kind: 'fail', status: 429 });
});
