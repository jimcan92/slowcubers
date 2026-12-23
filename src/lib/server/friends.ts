import { randomBytes } from 'node:crypto';
import { error, redirect } from '@sveltejs/kit';
import {
	and,
	asc,
	count,
	desc,
	eq,
	exists,
	gte,
	inArray,
	isNotNull,
	lt,
	ne,
	or,
	sql
} from 'drizzle-orm';
import { z } from 'zod';
import { withNext } from '#lib/next.ts';
import type { PbKind } from '#lib/timer/stats.ts';
import { audit } from './audit.ts';
import { HANDLE_RE } from './accounts/handle.ts';
import { initials } from './accounts/profile.ts';
import { bestsOf, solvesForBests } from './bests.ts';
import { getDb, schema, type Db } from './db/index.ts';
import type { Profile } from './db/schema.ts';
import { expireRequests } from './friend-expiry.ts';
import { inTurn, limitWaits, lockMembers, MemberBusy, withDeadline } from './member-turn.ts';
import { MEMBER_STATUSES } from './session.ts';

export const MAX_FRIENDS = 200;
export const MAX_SENT = 50;
export const REQUESTS_PER_DAY = 20;
export const SOLVES_SHOWN = 100;
const WEEK_DAYS = 7;
const NEW_BEST_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The one answer to every request that could not be told apart from outside: sent, unknown handle,
 * blocked, declined before, link only, banned or deleted.
 */
export const NEUTRAL = 'If that member accepts requests, they will see yours.';
const GONE = 'That is no longer there. Reload the page.';

const p = schema.profiles;
const f = schema.friendships;
const sent = schema.friendRequestsSent;
const b = schema.blocks;
const st = schema.friendSettings;

/** Members who may show up in Friends: not banned, not deleted, not pending deletion. */
const visible = inArray(p.status, [...MEMBER_STATUSES]);

type Ctx = { ip?: string | null; now?: Date };
export type Done = { ok: true; message: string };
export type Refused = { ok: false; status: 400 | 403 | 404 | 409 | 429; error: string };
export type Outcome = Done | Refused;

const done = (message: string): Done => ({ ok: true, message });
const refuse = (error: string, status: Refused['status'] = 400): Refused => ({
	ok: false,
	status,
	error
});

// ---------------------------------------------------------------- access and input

/** For pages: the logged-in member, or on to the login or the onboarding and back here after. */
export async function friendsMember(
	locals: App.Locals,
	url: URL
): Promise<{ db: Db; me: Profile }> {
	const db = await getDb();
	if (!db || !locals.user) redirect(303, withNext('/login', url.pathname));
	if (!locals.profile) redirect(303, withNext('/welcome', url.pathname));
	if (!MEMBER_STATUSES.includes(locals.profile.status)) error(403, 'You cannot use Friends');
	return { db, me: locals.profile };
}

export const handleField = z
	.string()
	.trim()
	.toLowerCase()
	.transform((h) => h.replace(/^@/, ''))
	.pipe(z.string().regex(HANDLE_RE, 'Use 3 to 20 letters, numbers or underscores.'));

export const handleForm = z.object({ handle: handleField });

const checkbox = z
	.literal('on')
	.optional()
	.transform((v) => v === 'on');

export const sharingForm = z.object({ bests: checkbox, activity: checkbox, solves: checkbox });
export const acceptForm = z.object({
	accept: z.enum(['handle', 'link'], 'Pick one of the two.')
});

const CODE_RE = /^[A-Za-z0-9_-]{24}$/;
/** 144 random bits. */
const newCode = () => randomBytes(18).toString('base64url');

// ---------------------------------------------------------------- settings

export type FriendSettings = typeof st.$inferSelect;

/** Minors start with requests by link only: nobody can reach them by guessing a handle. */
const defaultAccept = (age: Profile['ageBracket']) => (age === '18_plus' ? 'handle' : 'link');

/** The member's own settings, made with the defaults the first time. */
export async function friendSettingsOf(db: Db, me: Profile): Promise<FriendSettings> {
	const find = () => db.select().from(st).where(eq(st.userId, me.userId));
	const [row] = await find();
	if (row) return row;
	await db
		.insert(st)
		.values({
			userId: me.userId,
			acceptRequests: defaultAccept(me.ageBracket),
			friendCode: newCode()
		})
		.onConflictDoNothing();
	return (await find())[0];
}

export async function updateSharing(
	db: Db,
	me: Profile,
	input: z.infer<typeof sharingForm>,
	{ ip, now = new Date() }: Ctx = {}
): Promise<void> {
	await friendSettingsOf(db, me);
	await db
		.update(st)
		.set({
			shareBests: input.bests,
			shareActivity: input.activity,
			shareSolves: input.solves,
			sharingChosenAt: now
		})
		.where(eq(st.userId, me.userId));
	const on = Object.entries(input).flatMap(([k, v]) => (v ? [k] : []));
	await audit(db, {
		actorId: me.userId,
		action: 'friend.sharing',
		target: on.join(',') || 'nothing',
		ip
	});
}

export async function updateAccept(
	db: Db,
	me: Profile,
	accept: FriendSettings['acceptRequests'],
	{ ip }: Ctx = {}
): Promise<void> {
	await friendSettingsOf(db, me);
	await db.update(st).set({ acceptRequests: accept }).where(eq(st.userId, me.userId));
	await audit(db, { actorId: me.userId, action: 'friend.accept_from', target: accept, ip });
}

/** The old link and QR code stop working at once. */
export async function resetCode(db: Db, me: Profile, { ip }: Ctx = {}): Promise<void> {
	await friendSettingsOf(db, me);
	await db.update(st).set({ friendCode: newCode() }).where(eq(st.userId, me.userId));
	await audit(db, { actorId: me.userId, action: 'friend.link_reset', ip });
}

// ---------------------------------------------------------------- pairs

export type Target = { handle: string } | { code: string };

async function findMember(db: Db, target: Target) {
	const [row] = await db
		.select({
			userId: p.userId,
			handle: p.handle,
			displayName: p.displayName,
			ageBracket: p.ageBracket,
			accept: st.acceptRequests
		})
		.from(p)
		.leftJoin(st, eq(st.userId, p.userId))
		.where(
			and(visible, 'code' in target ? eq(st.friendCode, target.code) : eq(p.handle, target.handle))
		);
	if (!row) return null;
	return { ...row, accept: row.accept ?? defaultAccept(row.ageBracket) };
}

/** Who a friend link belongs to; null when it never existed, was reset, or its owner is gone. */
export async function linkOwner(db: Db, code: string) {
	const owner = CODE_RE.test(code) ? await findMember(db, { code }) : null;
	return owner && { userId: owner.userId, handle: owner.handle, displayName: owner.displayName };
}

/** The key of a pair's row. JavaScript and the "C" collation order these ids the same way. */
const ordered = (x: string, y: string) => (x < y ? { userA: x, userB: y } : { userA: y, userB: x });

function isPair(x: string, y: string) {
	const { userA, userB } = ordered(x, y);
	return and(eq(f.userA, userA), eq(f.userB, userB));
}

const mine = (userId: string) => or(eq(f.userA, userId), eq(f.userB, userId));

/** Only friends the member can see and so remove: not the banned or those pending deletion. */
async function friendCount(db: Db, userId: string): Promise<number> {
	const [{ n }] = await db
		.select({ n: count() })
		.from(f)
		.innerJoin(p, eq(p.userId, otherOf(userId)))
		.where(and(mine(userId), eq(f.status, 'accepted'), visible));
	return n;
}

async function makeFriends(tx: Db, me: string, requester: string, { ip, now = new Date() }: Ctx) {
	const set = { requester, status: 'accepted' as const, respondedAt: now };
	await tx
		.insert(f)
		.values({ ...ordered(me, requester), requestedAt: now, ...set })
		.onConflictDoUpdate({ target: [f.userA, f.userB], set });
	await tx
		.delete(sent)
		.where(
			or(
				and(eq(sent.senderId, me), eq(sent.targetId, requester)),
				and(eq(sent.senderId, requester), eq(sent.targetId, me))
			)
		);
	await audit(tx, { actorId: me, action: 'friend.accept', target: `user:${requester}`, ip });
}

/** Runs `work` with the member and the other one of the pair locked. */
async function locked(
	db: Db,
	me: string,
	other: string | undefined,
	work: (tx: Db) => Promise<Outcome>
): Promise<Outcome> {
	try {
		return await inTurn(me, () =>
			db.transaction(async (t) => {
				const tx = t as unknown as Db;
				await limitWaits(tx);
				await lockMembers(tx, other === undefined ? [me] : [me, other]);
				return work(tx);
			})
		);
	} catch (e) {
		if (e instanceof MemberBusy) return refuse('That did not work. Try again in a moment.', 429);
		throw e;
	}
}

/**
 * Asks someone to be friends, by exact handle or friend link. Whatever happened to the request,
 * the sender gets the same answer, the same entry under "Requests sent" and the same number of
 * database calls. When the other member already asked, both want it: they become friends.
 */
export async function requestFriend(
	db: Db,
	me: Profile,
	target: Target,
	ctx: Ctx = {}
): Promise<Outcome> {
	const now = ctx.now ?? new Date();
	if (me.status !== 'active') {
		return refuse('Your account is limited, so you cannot send friend requests now.', 403);
	}
	const other = await findMember(db, target);
	if (other?.userId === me.userId) return refuse('That is you. Pick someone else.');

	return locked(db, me.userId, other?.userId, async (tx) => {
		// First, and without looking at the target: a limit must not say anything about them.
		if ((await friendCount(tx, me.userId)) >= MAX_FRIENDS) {
			return refuse(`You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.`, 409);
		}
		if ((await listSent(tx, me.userId)).length >= MAX_SENT) {
			return refuse(`You have ${MAX_SENT} open requests, the most allowed. Cancel one first.`, 409);
		}
		// Whether a handle exists is public: /u/<handle> says so too.
		if (!other) return done(NEUTRAL);
		await expireRequests(tx, now, [me.userId, other.userId]);

		const [pair] = await tx.select().from(f).where(isPair(me.userId, other.userId));
		const blocked = await tx
			.select({ blockerId: b.blockerId })
			.from(b)
			.where(
				or(
					and(eq(b.blockerId, me.userId), eq(b.blockedId, other.userId)),
					and(eq(b.blockerId, other.userId), eq(b.blockedId, me.userId))
				)
			);
		const ids = [me.userId, other.userId];
		const asked = await tx
			.select({ by: sent.senderId, at: sent.createdAt })
			.from(sent)
			.where(and(inArray(sent.senderId, ids), inArray(sent.targetId, ids)));
		const askedMe = asked.some((x) => x.by === other.userId);
		// The sender's entry can be older than this try; both expire together.
		const at = asked.find((x) => x.by === me.userId)?.at ?? now;
		const theirFriends = await friendCount(tx, other.userId);

		if (blocked.some((x) => x.blockerId === me.userId)) {
			return refuse(`You blocked @${other.handle}. Unblock them first.`);
		}
		if (pair?.status === 'accepted') return refuse(`You and @${other.handle} are already friends.`);

		const theyBlockedMe = blocked.length > 0;
		if (askedMe && !theyBlockedMe && theirFriends < MAX_FRIENDS) {
			await makeFriends(tx, me.userId, other.userId, { ...ctx, now });
			return done(`You and @${other.handle} are now friends.`);
		}

		const declined = pair?.status === 'declined' && pair.requester === me.userId;
		const delivered =
			!theyBlockedMe && !declined && !askedMe && ('code' in target || other.accept === 'handle');

		const { userA, userB } = ordered(me.userId, other.userId);
		// One statement either way, so a request that is dropped takes no less time.
		await tx.execute(sql`
			insert into ${f} (user_a, user_b, requester, status, requested_at)
			select ${userA}::text, ${userB}::text, ${me.userId}::text, 'pending'::friendship_status,
				${at.toISOString()}::timestamptz
			where ${delivered}::boolean
			on conflict (user_a, user_b) do update set
				requester = excluded.requester, status = excluded.status,
				requested_at = excluded.requested_at, responded_at = null
			where friendships.status = 'declined'`);
		await tx
			.insert(sent)
			.values({ senderId: me.userId, targetId: other.userId, createdAt: at })
			.onConflictDoNothing();
		await audit(tx, {
			actorId: me.userId,
			action: 'friend.request',
			target: `user:${other.userId}`,
			ip: ctx.ip
		});
		return done(NEUTRAL);
	});
}

/** Like `locked`, for someone from the member's own lists. */
async function withMember(
	db: Db,
	me: Profile,
	handle: string,
	work: (tx: Db, otherId: string) => Promise<Outcome>
): Promise<Outcome> {
	const other = await findMember(db, { handle });
	if (!other || other.userId === me.userId) return refuse(GONE, 404);
	return locked(db, me.userId, other.userId, (tx) => work(tx, other.userId));
}

const receivedFrom = (me: string, sender: string) =>
	and(isPair(me, sender), eq(f.status, 'pending'), eq(f.requester, sender));

export const acceptRequest = (db: Db, me: Profile, handle: string, ctx: Ctx = {}) =>
	withMember(db, me, handle, async (tx, other) => {
		const [request] = await tx.select().from(f).where(receivedFrom(me.userId, other));
		if (!request) return refuse(GONE, 404);
		if ((await friendCount(tx, me.userId)) >= MAX_FRIENDS) {
			return refuse(`You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.`, 409);
		}
		if ((await friendCount(tx, other)) >= MAX_FRIENDS) {
			return refuse('This request cannot be accepted right now.', 409);
		}
		await makeFriends(tx, me.userId, other, ctx);
		return done(`You and @${handle} are now friends.`);
	});

/** The sender is not told: their entry under "Requests sent" stays. */
export const declineRequest = (
	db: Db,
	me: Profile,
	handle: string,
	{ now = new Date() }: Ctx = {}
) =>
	withMember(db, me, handle, async (tx, other) => {
		const rows = await tx
			.update(f)
			.set({ status: 'declined', respondedAt: now })
			.where(receivedFrom(me.userId, other))
			.returning({ a: f.userA });
		return rows.length ? done('Request declined. They are not told.') : refuse(GONE, 404);
	});

/** A declined row stays, so cancelling and asking again does not get around the wait. */
export const cancelRequest = (db: Db, me: Profile, handle: string) =>
	withMember(db, me, handle, async (tx, other) => {
		await tx.delete(f).where(receivedFrom(other, me.userId));
		const rows = await tx
			.delete(sent)
			.where(and(eq(sent.senderId, me.userId), eq(sent.targetId, other)))
			.returning({ id: sent.targetId });
		return rows.length ? done('Request cancelled.') : refuse(GONE, 404);
	});

export const unfriend = (db: Db, me: Profile, handle: string, { ip }: Ctx = {}) =>
	withMember(db, me, handle, async (tx, other) => {
		const rows = await tx
			.delete(f)
			.where(and(isPair(me.userId, other), eq(f.status, 'accepted')))
			.returning({ a: f.userA });
		if (!rows.length) return refuse(GONE, 404);
		await audit(tx, {
			actorId: me.userId,
			action: 'friend.remove',
			target: `user:${other}`,
			ip
		});
		return done(`@${handle} is no longer your friend.`);
	});

/** An id no member has. */
const NOBODY = '';

/**
 * Blocks any member by exact handle, also one who cannot be seen now and may come back. The answer
 * and the statements are the same when there is no such member. The other side keeps seeing their
 * own request as sent, so nothing tells them.
 */
export async function blockMember(
	db: Db,
	me: Profile,
	handle: string,
	{ ip }: Ctx = {}
): Promise<Outcome> {
	if (handle === me.handle) return refuse('That is you. Pick someone else.');
	const answer = done(`If @${handle} is a member, they are blocked now. They are not told.`);
	const [row] = await db.select({ id: p.userId }).from(p).where(eq(p.handle, handle));
	const other = row?.id ?? NOBODY;
	return locked(db, me.userId, other, async (tx) => {
		await tx.delete(f).where(isPair(me.userId, other));
		await tx.delete(sent).where(and(eq(sent.senderId, me.userId), eq(sent.targetId, other)));
		await tx.execute(sql`
			insert into ${b} (blocker_id, blocked_id)
			select ${me.userId}::text, id from ${schema.user} where id = ${other}
			on conflict do nothing`);
		await audit(tx, {
			actorId: me.userId,
			action: 'friend.block',
			target: row ? `user:${other}` : 'nobody',
			ip
		});
		return answer;
	});
}

export const unblockMember = (db: Db, me: Profile, handle: string, { ip }: Ctx = {}) =>
	withMember(db, me, handle, async (tx, other) => {
		const rows = await tx
			.delete(b)
			.where(and(eq(b.blockerId, me.userId), eq(b.blockedId, other)))
			.returning({ id: b.blockedId });
		if (!rows.length) return refuse(GONE, 404);
		await audit(tx, { actorId: me.userId, action: 'friend.unblock', target: `user:${other}`, ip });
		return done(`You unblocked @${handle}.`);
	});

// ---------------------------------------------------------------- lists

const person = { handle: p.handle, displayName: p.displayName };
const byName = [asc(sql`lower(${p.displayName})`), asc(p.handle)];

/** The other member of a pair the user is in. */
const otherOf = (userId: string) =>
	sql`case when ${f.userA} = ${userId} then ${f.userB} else ${f.userA} end`;

export function listFriends(db: Db, userId: string) {
	return db
		.select({ ...person, since: f.respondedAt })
		.from(f)
		.innerJoin(p, eq(p.userId, otherOf(userId)))
		.where(and(mine(userId), eq(f.status, 'accepted'), visible))
		.orderBy(...byName);
}

const receivedBy = (userId: string) =>
	and(mine(userId), eq(f.status, 'pending'), ne(f.requester, userId), visible);

export function listReceived(db: Db, userId: string) {
	return db
		.select({ ...person, at: f.requestedAt })
		.from(f)
		.innerJoin(p, eq(p.userId, f.requester))
		.where(receivedBy(userId))
		.orderBy(desc(f.requestedAt));
}

export async function countReceived(db: Db, userId: string): Promise<number> {
	const [{ n }] = await db
		.select({ n: count() })
		.from(f)
		.innerJoin(p, eq(p.userId, f.requester))
		.where(receivedBy(userId));
	return n;
}

export function listSent(db: Db, userId: string) {
	return db
		.select({ ...person, at: sent.createdAt })
		.from(sent)
		.innerJoin(p, eq(p.userId, sent.targetId))
		.where(and(eq(sent.senderId, userId), visible))
		.orderBy(desc(sent.createdAt));
}

export function listBlocked(db: Db, userId: string) {
	return db
		.select({ ...person, at: b.createdAt })
		.from(b)
		.innerJoin(p, eq(p.userId, b.blockedId))
		.where(and(eq(b.blockerId, userId), visible))
		.orderBy(...byName);
}

/** For "Download my data": other members only by handle, and nothing they did in secret. */
export async function exportFriends(db: Db, userId: string) {
	const [settings] = await db
		.select({
			shareBests: st.shareBests,
			shareActivity: st.shareActivity,
			shareSolves: st.shareSolves,
			acceptRequests: st.acceptRequests,
			friendCode: st.friendCode,
			sharingChosenAt: st.sharingChosenAt
		})
		.from(st)
		.where(eq(st.userId, userId));
	const handles = <T extends { handle: string; displayName: string }>(rows: T[]) =>
		rows.map(({ displayName: _, ...rest }) => rest);
	return {
		friendSettings: settings ?? null,
		friends: handles(await listFriends(db, userId)),
		friendRequestsReceived: handles(await listReceived(db, userId)),
		friendRequestsSent: handles(await listSent(db, userId)),
		blocked: handles(await listBlocked(db, userId))
	};
}

// ---------------------------------------------------------------- what a friend shares

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * When today began in Manila (always UTC+8). Activity and solves stop there: anything newer would
 * show that a friend is here now.
 */
export function startOfToday(now: Date): Date {
	const local = now.getTime() + MANILA_OFFSET_MS;
	return new Date(Math.floor(local / DAY_MS) * DAY_MS - MANILA_OFFSET_MS);
}

/** Only the day: the clock time would show when a friend is usually here. */
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });

export interface FriendView {
	handle: string;
	displayName: string;
	initials: string;
	bests:
		| {
				eventId: string;
				eventName: string;
				single: number | null;
				ao5: number | null;
				ao12: number | null;
		  }[]
		| null;
	/** Whole days, up to yesterday. */
	activity: {
		solvesThisWeek: number;
		newBests: { eventId: string; eventName: string; kinds: PbKind[] }[];
	} | null;
	/** Up to yesterday. No scrambles: a synced one can be any text. */
	solves: {
		event: string;
		events: { id: string; name: string }[];
		rows: {
			timeMs: number;
			penalty: 'none' | 'plus2' | 'dnf';
			date: string;
		}[];
	} | null;
}

/**
 * Null for anyone who is not an accepted friend right now, whether the handle exists or not.
 * Checked every time, also when the bests below come from memory. Throws MemberBusy.
 */
export async function friendView(
	db: Db,
	userId: string,
	handle: string,
	event: string | null = null,
	now = new Date()
): Promise<FriendView | null> {
	const [friend] = await db
		.select({
			...person,
			userId: p.userId,
			shareBests: st.shareBests,
			shareActivity: st.shareActivity,
			shareSolves: st.shareSolves
		})
		.from(p)
		.innerJoin(f, and(mine(userId), eq(p.userId, otherOf(userId)), eq(f.status, 'accepted')))
		.leftJoin(st, eq(st.userId, p.userId))
		.where(and(eq(p.handle, handle.toLowerCase()), visible));
	if (!friend) return null;

	const { shareBests, shareActivity, shareSolves } = friend;
	const today = startOfToday(now);
	const daysAgo = (n: number) => new Date(today.getTime() - n * DAY_MS);
	const events = shareBests || shareActivity ? await eventBests(db, friend.userId) : [];
	const s = schema.solves;

	let activity: FriendView['activity'] = null;
	if (shareActivity) {
		const [{ n }] = await db
			.select({ n: count() })
			.from(s)
			.where(
				and(
					eq(s.userId, friend.userId),
					gte(s.createdAt, daysAgo(WEEK_DAYS)),
					lt(s.createdAt, today)
				)
			);
		const since = daysAgo(NEW_BEST_DAYS);
		const ends = await bestsUntil(db, userId, friend.userId, events, today);
		activity = {
			solvesThisWeek: n,
			newBests: events.flatMap((e, i) => {
				const at = ends[i];
				const kinds = (Object.keys(at) as PbKind[]).filter((k) => {
					const day = at[k];
					return day !== null && day >= since;
				});
				return kinds.length ? [{ eventId: e.eventId, eventName: e.eventName, kinds }] : [];
			})
		};
	}

	let solves: FriendView['solves'] = null;
	if (shareSolves) {
		const past = and(eq(s.userId, friend.userId), lt(s.createdAt, today));
		const e = schema.events;
		const solved = await db
			.select({ id: e.id, name: e.name })
			.from(e)
			.where(
				exists(
					db
						.select({ id: s.id })
						.from(s)
						.where(and(past, eq(s.eventId, e.id)))
				)
			)
			.orderBy(asc(e.sortOrder));
		const pick = solved.find((x) => x.id === event) ?? solved[0];
		const rows = pick
			? await db
					.select({ timeMs: s.timeMs, penalty: s.penalty, createdAt: s.createdAt })
					.from(s)
					.where(and(past, eq(s.eventId, pick.id)))
					.orderBy(desc(s.createdAt), desc(s.id))
					.limit(SOLVES_SHOWN)
			: [];
		solves = {
			event: pick?.id ?? '',
			events: solved,
			rows: rows.map(({ createdAt, ...row }) => ({ ...row, date: dayFormat.format(createdAt) }))
		};
	}

	return {
		handle: friend.handle,
		displayName: friend.displayName,
		initials: initials(friend.displayName),
		bests: shareBests
			? events
					.filter((e) => e.single !== null)
					.map(({ eventId, eventName, single, ao5, ao12 }) => ({
						eventId,
						eventName,
						single,
						ao5,
						ao12
					}))
			: null,
		activity,
		solves
	};
}

type EventBests = Awaited<ReturnType<typeof eventBests>>[number];

type BestTimes = Record<PbKind, Date | null>;

const MAX_PAST_BESTS = 1000;
/** Per friend and event: going through tens of thousands of solves is for once a day and change. */
const pastBests = new Map<string, { version: string; times: Promise<BestTimes> }>();

/** Test helper. */
export const _pastBestsCount = () => pastBests.size;

/** When the bests as they were at `end` were set, for each of the events. */
async function bestsUntil(
	db: Db,
	viewerId: string,
	userId: string,
	events: EventBests[],
	end: Date
): Promise<BestTimes[]> {
	const now = events.map((e) => ({ single: e.singleAt, ao5: e.ao5At, ao12: e.ao12At }));
	// A newer best took the place of the one to show, whose absence would tell about it.
	const isNewer = (at: BestTimes) => Object.values(at).some((d) => d && d >= end);
	if (!now.some(isNewer)) return now;

	const load = async (e: EventBests): Promise<BestTimes> => {
		const old = await db.transaction(async (t) => {
			const tx = t as unknown as Db;
			await limitWaits(tx);
			return bestsOf(e.eventId, await solvesForBests(tx, userId, e.eventId, end));
		});
		return {
			single: old.single?.at ?? null,
			ao5: old.ao5?.at ?? null,
			ao12: old.ao12?.at ?? null
		};
	};
	const remembered = (e: EventBests) => {
		const key = `${userId}:${e.eventId}`;
		const version = `${end.getTime()}:${e.updatedAt.getTime()}`;
		const hit = pastBests.get(key);
		if (hit?.version === version) return hit.times;
		// Kept from the start, so others who look at the same time wait for this one.
		const entry = { version, times: withDeadline(load(e)) };
		pastBests.delete(key);
		pastBests.set(key, entry);
		if (pastBests.size > MAX_PAST_BESTS) pastBests.delete(pastBests.keys().next().value!);
		entry.times.catch(() => {
			if (pastBests.get(key) === entry) pastBests.delete(key);
		});
		return entry.times;
	};
	return inTurn(viewerId, async () => {
		const out: BestTimes[] = [];
		for (const [i, e] of events.entries()) out.push(isNewer(now[i]) ? await remembered(e) : now[i]);
		return out;
	});
}

function eventBests(db: Db, userId: string) {
	const mb = schema.memberBests;
	return db
		.select({
			eventId: mb.eventId,
			eventName: schema.events.name,
			single: mb.singleMs,
			ao5: mb.ao5Ms,
			ao12: mb.ao12Ms,
			singleAt: mb.singleAt,
			ao5At: mb.ao5At,
			ao12At: mb.ao12At,
			updatedAt: mb.updatedAt
		})
		.from(mb)
		.innerJoin(schema.events, eq(schema.events.id, mb.eventId))
		.where(eq(mb.userId, userId))
		.orderBy(asc(schema.events.sortOrder));
}

// ---------------------------------------------------------------- board

const boardQuery = z.object({
	event: z
		.string()
		.regex(/^[a-z0-9]{3,8}$/)
		.catch('333'),
	type: z.enum(['single', 'ao5', 'ao12']).catch('single')
});
export type BoardQuery = z.infer<typeof boardQuery>;

export function parseBoardQuery(params: URLSearchParams): BoardQuery {
	return boardQuery.parse({
		event: params.get('event') ?? undefined,
		// The other ranking tabs only know single and average.
		type: params.get('type')?.replace(/^average$/, 'ao5')
	});
}

/** The member and the friends who share their bests, ranked by practice times. */
export async function friendsBoard(db: Db, userId: string, query: BoardQuery) {
	const mb = schema.memberBests;
	const [events, friends] = await Promise.all([
		db
			.select({ id: schema.events.id, name: schema.events.name })
			.from(schema.events)
			.orderBy(asc(schema.events.sortOrder)),
		db
			.select({ userId: p.userId, shares: st.shareBests })
			.from(f)
			.innerJoin(p, eq(p.userId, otherOf(userId)))
			.leftJoin(st, eq(st.userId, p.userId))
			.where(and(mine(userId), eq(f.status, 'accepted'), visible))
	]);
	const q = events.some((e) => e.id === query.event) ? query : { ...query, event: '333' };
	const value = { single: mb.singleMs, ao5: mb.ao5Ms, ao12: mb.ao12Ms }[q.type];
	const shown = [userId, ...friends.filter((x) => x.shares).map((x) => x.userId)];
	const rows = await db
		.select({
			...person,
			value: sql<number>`${value}`.mapWith(Number),
			rank: sql<number>`rank() over (order by ${value})`.mapWith(Number),
			me: sql<boolean>`${mb.userId} = ${userId}`
		})
		.from(mb)
		.innerJoin(p, eq(p.userId, mb.userId))
		.where(and(eq(mb.eventId, q.event), inArray(mb.userId, shown), isNotNull(value)))
		.orderBy(asc(value), ...byName);
	return { query: q, events, friends: friends.length, rows };
}
