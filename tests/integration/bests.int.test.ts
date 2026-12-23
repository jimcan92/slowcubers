import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { indexedDB, IDBKeyRange } from 'fake-indexeddb';
import { backfillBests } from '../../src/lib/server/bests.ts';
import { schema, type Db } from '../../src/lib/server/db/index.ts';
import { deleteSolves, syncSolves, type ClientSolve } from '../../src/lib/server/solves.ts';
import { defaultSessionId, listSolves, saveSolve, SlowCubersDb } from '../../src/lib/timer/db.ts';
import { resultOf, sessionStats, type Result } from '../../src/lib/timer/stats.ts';
import { freshDb, login, restoreEnv, uuid } from './helpers.ts';

let db: Db;
let userId: string;

beforeEach(async () => {
	db = await freshDb();
	({ userId } = await login({ email: 'b@test.invalid', handle: 'bester' }));
});

afterAll(restoreEnv);

/** Seeded, so a failure can be repeated. */
function random(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const T0 = Date.UTC(2026, 0, 1);

function randomSolves(next: () => number, n: number, eventId: string): ClientSolve[] {
	const sessions = [null, defaultSessionId(eventId), 'session-b', 'session-c'];
	return Array.from({ length: n }, (_, i) => {
		const luck = next();
		return {
			clientId: uuid(),
			eventId,
			sessionId: sessions[Math.floor(next() * sessions.length)],
			timeMs: 8000 + Math.floor(next() * 6000),
			penalty: luck < 0.15 ? 'dnf' : luck < 0.3 ? 'plus2' : 'none',
			inspectionMs: null,
			scramble: 'R U',
			source: 'timer',
			// Some at the same moment.
			createdAt: T0 + Math.floor(i / 2) * 5000 + (next() < 0.8 ? (i % 2) * 2000 : 0)
		} as ClientSolve;
	});
}

/** What the timer itself shows: its own database and statistics, per session. */
async function onDevice(solves: ClientSolve[], eventId: string) {
	const local = new SlowCubersDb(`dev-${uuid()}`, { indexedDB, IDBKeyRange });
	const ids = new Set<string>();
	for (const s of solves) {
		const sessionId = s.sessionId ?? defaultSessionId(eventId);
		ids.add(sessionId);
		await saveSolve(local, { ...s, sessionId, inspectionMs: null });
	}
	const best = { singleMs: null, ao5Ms: null, ao12Ms: null } as Record<string, number | null>;
	for (const id of ids) {
		const stats = sessionStats((await listSolves(local, eventId, id)).map(resultOf));
		for (const [key, value] of [
			['singleMs', stats.single.best],
			['ao5Ms', stats.ao5.best],
			['ao12Ms', stats.ao12.best]
		] as [string, Result | undefined][]) {
			if (value != null && (best[key] === null || value < best[key])) best[key] = value;
		}
	}
	local.close();
	return best;
}

async function stored(eventId = '333') {
	const mb = schema.memberBests;
	const [row] = await db
		.select()
		.from(mb)
		.where(and(eq(mb.userId, userId), eq(mb.eventId, eventId)));
	return row;
}

const pick = (row: Awaited<ReturnType<typeof stored>>) => ({
	singleMs: row.singleMs,
	ao5Ms: row.ao5Ms,
	ao12Ms: row.ao12Ms
});

/** `size`: 1 for solves that may be close together, which a batch must not be. */
async function push(solves: ClientSolve[], size = 50) {
	for (let i = 0; i < solves.length; i += size) {
		const res = await syncSolves(db, userId, solves.slice(i, i + size));
		expect(res.ok, JSON.stringify(res)).toBe(true);
	}
}

describe('member_bests', () => {
	it.each([1, 2, 3, 4, 5, 6])(
		'matches the timer on random solves, edits and deletions (seed %i)',
		async (seed) => {
			const next = random(seed);
			let solves = randomSolves(next, 90, '333');
			await push(solves);
			expect(pick(await stored())).toEqual(await onDevice(solves, '333'));

			// Edits, as the client sends them: delete, then the same id again.
			const edited = solves.filter(() => next() < 0.1);
			await deleteSolves(
				db,
				userId,
				edited.map((s) => s.clientId)
			);
			for (const s of edited) s.penalty = s.penalty === 'dnf' ? 'none' : 'dnf';
			await push(edited, 1);
			expect(pick(await stored())).toEqual(await onDevice(solves, '333'));

			const gone = new Set(solves.filter(() => next() < 0.4).map((s) => s.clientId));
			await deleteSolves(db, userId, [...gone]);
			solves = solves.filter((s) => !gone.has(s.clientId));
			expect(pick(await stored())).toEqual(await onDevice(solves, '333'));

			// A whole session removed.
			const session = solves.filter((s) => s.sessionId === 'session-b');
			await deleteSolves(
				db,
				userId,
				session.map((s) => s.clientId)
			);
			solves = solves.filter((s) => s.sessionId !== 'session-b');
			expect(pick(await stored())).toEqual(await onDevice(solves, '333'));
		}
	);

	it('never makes an average out of two sessions', async () => {
		const at = (i: number, sessionId: string) => ({
			...randomSolves(random(9), 1, '333')[0],
			sessionId,
			penalty: 'none' as const,
			clientId: uuid(),
			createdAt: T0 + i * 10_000
		});
		await push([0, 1, 2].map((i) => at(i, 'a')).concat([3, 4].map((i) => at(i, 'b'))));
		expect(await stored()).toMatchObject({ ao5Ms: null, ao5At: null });
		await push([at(5, 'a'), at(6, 'a')]);
		expect((await stored()).ao5At).toEqual(new Date(T0 + 60_000));
	});

	it('refreshes only the event that changed, and goes with its last solve', async () => {
		const cube = randomSolves(random(1), 6, '333');
		const mini = randomSolves(random(2), 6, '222');
		await push(cube);
		await push(mini);
		const old = new Date(0);
		await db.update(schema.memberBests).set({ updatedAt: old });
		await deleteSolves(
			db,
			userId,
			mini.map((s) => s.clientId)
		);
		expect(await stored('222')).toBeUndefined();
		expect((await stored('333')).updatedAt).toEqual(old);
	});

	it('keeps an event with only DNFs, without times', async () => {
		await push(randomSolves(random(3), 5, '333').map((s) => ({ ...s, penalty: 'dnf' as const })));
		expect(pick(await stored())).toEqual({ singleMs: null, ao5Ms: null, ao12Ms: null });
	});

	it('is filled for older solves by the backfill, which can run twice', async () => {
		const solves = randomSolves(random(4), 80, '333');
		await push(solves);
		const before = await stored();
		await db.delete(schema.memberBests);
		expect(await backfillBests(db)).toEqual({ members: 1, events: 1 });
		expect(pick(await stored())).toEqual(pick(before));
		await backfillBests(db);
		expect(pick(await stored())).toEqual(pick(before));
	});

	it('copes with a member who has 30,000 solves', async () => {
		const next = random(5);
		for (let i = 0; i < 30; i++) {
			await db.insert(schema.solves).values(
				Array.from({ length: 1000 }, (_, j) => ({
					userId,
					eventId: '333',
					timeMs: 9000 + Math.floor(next() * 5000),
					scramble: 'R',
					clientId: uuid(),
					createdAt: new Date(T0 + (i * 1000 + j) * 10_000),
					syncedAt: new Date(T0)
				}))
			);
		}
		const started = performance.now();
		await push([
			{
				clientId: uuid(),
				eventId: '333',
				sessionId: null,
				timeMs: 5000,
				penalty: 'none',
				inspectionMs: null,
				scramble: 'R',
				source: 'timer',
				createdAt: T0 + 1e9
			}
		]);
		const ms = performance.now() - started;
		console.log(`one new solve on top of 30,000: ${Math.round(ms)} ms`);
		expect((await stored()).singleMs).toBe(5000);
		expect(ms).toBeLessThan(5000);
	});
});
