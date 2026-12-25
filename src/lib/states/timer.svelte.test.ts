import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openMemberDb, openSharedDb } from '#lib/timer/accounts.ts';
import { LEGACY_KEY, SlowCubersDb } from '#lib/timer/db.ts';
import { parseImport } from '#lib/timer/import.ts';
import { DEFAULT_SETTINGS, TimerState, UNDO_MS, readSettings } from './timer.svelte.ts';

let n = 0;

function make(name = `state-${++n}`) {
	return new TimerState(() => new SlowCubersDb(name));
}

async function started(name?: string) {
	const t = make(name);
	await t.setAccount(null);
	return t;
}

beforeEach(() => localStorage.clear());

describe('TimerState', () => {
	it('migrates, loads, records, edits and deletes solves', async () => {
		localStorage.setItem(
			LEGACY_KEY,
			JSON.stringify([{ id: 'x', event: '333', scramble: 'R', ms: 9000, penalty: '+2', at: 1 }])
		);
		const t = make();
		await Promise.all([t.setAccount(null), t.init(), t.init()]);
		expect(t.loaded).toBe(true);
		expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
		expect(t.solves.map((s) => s.penalty)).toEqual(['plus2']);
		expect(t.stats.single.best).toBe(11_000);

		const s = await t.addSolve({ timeMs: 8000, penalty: 'none', inspectionMs: 5000 }, 'U');
		expect(t.last?.clientId).toBe(s.clientId);
		await t.setPenalty(s.clientId, 'dnf');
		expect(t.results.at(-1)).toBeNull();
		await t.editTime(s.clientId, 7000.4);
		expect(t.last).toMatchObject({ timeMs: 7000, source: 'manual' });

		await t.remove(s.clientId);
		expect(t.solves).toHaveLength(1);
		await t.restore(s.clientId);
		expect(t.solves).toHaveLength(2);
	});

	describe('two tabs', () => {
		const five = { timeMs: 5000, penalty: 'none', inspectionMs: null } as const;

		it('sees what the other one did, once asked to', async () => {
			const [a, b] = [await started('tabs'), await started('tabs')];
			const { clientId } = await a.addSolve(five, 'R');
			await vi.waitFor(() => expect(b.stale).toBe(true));
			// Nothing changes by itself: a solve may be running.
			expect(b.solves).toEqual([]);
			await b.refresh();
			expect(b.stale).toBe(false);
			expect(b.solves.map((s) => s.clientId)).toEqual([clientId]);
			expect(a.stale).toBe(false);

			await b.remove(clientId);
			await vi.waitFor(() => expect(a.stale).toBe(true));
			await a.refresh();
			expect(a.solves).toEqual([]);

			await a.newSession('Two');
			await vi.waitFor(() => expect(b.stale).toBe(true));
			await b.refresh();
			expect(b.sessions.map((s) => s.name)).toEqual(['Session 1', 'Two']);
			expect(b.sessionId).toBe('333:default');
		});

		it('of another account do not matter', async () => {
			const [a, b] = [make('mine'), make('theirs')];
			await Promise.all([a.setAccount(null), b.setAccount('b')]);
			await a.addSolve(five, 'R');
			await new Promise((r) => setTimeout(r, 50));
			expect(b.stale).toBe(false);
			b['sync']?.stop();
		});

		/** A state whose database is at hand, with one solve. */
		async function withDb() {
			const db = new SlowCubersDb(`state-${++n}`);
			const t = new TimerState(() => db);
			await t.setAccount(null);
			await t.addSolve(five, 'R');
			return { db, t };
		}

		it('a solve saved while a refresh reads is not lost', async () => {
			const { db, t } = await withDb();
			const where = db.solves.where.bind(db.solves);
			// Between the read of the solves and showing them.
			vi.spyOn(db.solves, 'where').mockImplementationOnce(((index: string) => {
				const query = where(index);
				const between = query.between.bind(query);
				query.between = (...range) => {
					const all = between(...range);
					const filter = all.filter.bind(all);
					all.filter = (keep: Parameters<typeof filter>[0]) => {
						const kept = filter(keep);
						const toArray = kept.toArray.bind(kept);
						kept.toArray = (async () => {
							const read = await toArray();
							await t.addSolve(five, 'U');
							return read;
						}) as never;
						return kept;
					};
					return all;
				};
				return query;
			}) as never);
			await t.refresh();
			expect(t.solves.map((s) => s.scramble)).toEqual(['R', 'U']);
		});

		it('a solve that a refresh reads while it is being saved shows once', async () => {
			const { db, t } = await withDb();
			const put = db.solves.put.bind(db.solves);
			vi.spyOn(db.solves, 'put').mockImplementationOnce((async (solve: never) => {
				const key = await put(solve);
				await t.refresh();
				return key;
			}) as never);
			await t.addSolve(five, 'U');
			expect(t.solves.map((s) => s.scramble)).toEqual(['R', 'U']);
		});
	});

	it('switches events and sessions and remembers them', async () => {
		const t = await started();
		await t.selectEvent('222');
		await t.newSession('Warmup');
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1', 'Warmup']);
		await t.renameSession(t.sessionId, 'Main');
		expect(t.sessions.map((s) => s.name)).toContain('Main');
		await t.addSolve({ timeMs: 3000, penalty: 'none', inspectionMs: null }, 'R');

		const saved = JSON.parse(localStorage.getItem('slowcubers:timer-current') ?? '{}');
		expect(saved.eventId).toBe('222');

		expect(t.settings.hideTime).toBe(false);
		expect(t.settings.keepAwake).toBe(false);
		t.saveSettings({ inspection: false, hideTime: true, keepAwake: true });
		expect(JSON.parse(localStorage.getItem('slowcubers:timer-settings') ?? '{}').inspection).toBe(
			false
		);

		const again = await started(`state-${n}`);
		expect(again.eventId).toBe('222');
		expect(again.solves).toHaveLength(1);
		expect(again.settings.inspection).toBe(false);
		expect(again.settings.hideTime).toBe(true);
		expect(again.settings.keepAwake).toBe(true);
	});

	it('knows solves from before this visit, and counts those finished in it', async () => {
		const start = Date.now();
		const t = await started();
		expect(t.finished).toBe(0);
		await t.addSolve({ timeMs: 3000, penalty: 'none', inspectionMs: null }, 'R');
		expect(t.finished).toBe(1);
		expect(await t.hasSolvesBefore(start)).toBe(false);
		const again = await started(`state-${n}`);
		expect(again.finished).toBe(0);
		expect(await again.hasSolvesBefore(Date.now() + 1)).toBe(true);
	});

	it('throws when used before the account is known', async () => {
		await expect(make().selectSession('x')).rejects.toThrow(/setAccount/);
		await expect(make().init()).rejects.toThrow(/setAccount/);
	});

	it('falls back to defaults for unknown saved settings', () => {
		expect(readSettings({ timerSize: 'huge' as never, holdMs: 7, sound: false })).toEqual({
			...DEFAULT_SETTINGS,
			sound: false
		});
	});

	it('keeps the panel shown unless it was hidden, across reloads', async () => {
		expect(readSettings({}).panel).toBe(true);
		expect(readSettings({ panel: 'no' as never }).panel).toBe(true);
		const t = await started();
		t.saveSettings({ panel: false });
		const again = await started();
		expect(again.settings.panel).toBe(false);
	});

	it('types times only when asked to', () => {
		expect(readSettings({}).typing).toBe(false);
		expect(readSettings({ typing: true }).typing).toBe(true);
		expect(readSettings({ typing: 'yes' } as never).typing).toBe(false);
	});

	it('exports the solves of every event and session, without deleted ones', async () => {
		const t = await started();
		expect((await t.exportFile()).count).toBe(0);
		const five = { timeMs: 5000, penalty: 'none', inspectionMs: null } as const;
		await t.addSolve(five, 'R');
		await t.newSession('Two');
		await t.addSolve(five, 'U');
		const gone = await t.addSolve(five, 'F');
		await t.remove(gone.clientId);
		await t.selectEvent('222');
		await t.addSolve(five, 'L');

		const { text, count } = await t.exportFile();
		expect(count).toBe(3);
		const parsed = parseImport(text, '333');
		expect(
			parsed.sessions.map((s) => [s.eventId, s.name, s.solves.map((x) => x.scramble)])
		).toEqual([
			['333', 'Session 1 (3x3)', ['R']],
			['333', 'Two', ['U']],
			['222', 'Session 1 (2x2)', ['L']]
		]);
		expect(await t.importFile(parsed)).toEqual({ added: 0, duplicates: 3 });
	});

	it('imports a file and opens the session it went to', async () => {
		const t = await started();
		const file = JSON.stringify({
			session1: [[[0, 5000], 'R', '', 1_700_000_000]],
			properties: { sessionData: { 1: { name: 'Two', opt: { scrType: '222so' } } } }
		});
		expect(await t.importFile(parseImport(file, '333'))).toEqual({ added: 1, duplicates: 0 });
		expect(t.eventId).toBe('222');
		expect(t.sessions.find((s) => s.id === t.sessionId)?.name).toBe('Two');
		expect(t.stats.single.best).toBe(5000);
	});
});

describe('records over all sessions', () => {
	// Tests are quicker than people: without this, solves share a millisecond and have no order.
	beforeEach(() => {
		let ms = Date.now();
		vi.spyOn(Date, 'now').mockImplementation(() => ++ms);
	});
	afterEach(() => void vi.restoreAllMocks());

	const add = (t: TimerState, ms: number) =>
		t.addSolve({ timeMs: ms, penalty: 'none', inspectionMs: null }, 'R');
	const known = (t: TimerState) => vi.waitFor(() => expect(t.others).toBeDefined());

	/** 10.00 and 11.00 in Session 1, then an open session "Two" without solves. */
	async function two() {
		const t = await started();
		const first = await add(t, 10_000);
		const second = await add(t, 11_000);
		await t.newSession('Two');
		await known(t);
		return { t, first, second };
	}

	it('slower than an old record is a session best only, faster is a PB', async () => {
		const { t } = await two();
		await add(t, 13_000);
		expect(t.beaten).toEqual({ pbs: [], session: [] });
		await add(t, 12_000);
		expect(t.beaten).toEqual({ pbs: [], session: ['single'] });
		const s = await add(t, 9000);
		expect(t.beaten).toEqual({ pbs: ['single'], session: [] });
		expect(t.pbs?.map((p) => p.index)).toEqual([2]);

		// An edit counts at once.
		await t.setPenalty(s.clientId, 'plus2');
		expect(t.beaten).toEqual({ pbs: [], session: ['single'] });
		await t.setPenalty(s.clientId, 'dnf');
		expect(t.beaten).toEqual({ pbs: [], session: [] });
		await t.editTime(s.clientId, 8000);
		await t.setPenalty(s.clientId, 'none');
		expect(t.beaten).toEqual({ pbs: ['single'], session: [] });
		await t.remove(s.clientId);
		expect(t.pbs).toEqual([]);
	});

	it('averages do not cross sessions, and all solves are in the order made', async () => {
		const { t, first } = await two();
		for (const ms of [12_000, 13_000, 14_000]) await add(t, ms);
		expect(t.allSolves.map((s) => s.timeMs)).toEqual([10_000, 11_000, 12_000, 13_000, 14_000]);
		expect(t.allSolves[0].clientId).toBe(first.clientId);
		expect(t.allStats.count).toBe(5);
		expect(t.allStats.ao5.current).toBeUndefined();
		expect(t.allStats.mo3.current).toBe(13_000);
	});

	it('edits, deletes and restores a solve of another session', async () => {
		const { t, first } = await two();
		const session = t.sessionId;
		await add(t, 12_000);
		await t.setPenalty(first.clientId, 'dnf');
		expect(t.allStats.single.best).toBe(11_000);
		await t.editTime(first.clientId, 20_000);
		await t.setPenalty(first.clientId, 'none');
		expect(t.allSolves[0]).toMatchObject({ timeMs: 20_000, source: 'manual' });
		await t.remove(first.clientId);
		expect(t.allSolves).toHaveLength(2);
		expect(t.solves).toHaveLength(1);
		await t.restore(first.clientId);
		await vi.waitFor(() => expect(t.allSolves).toHaveLength(3));
		expect(t.sessionId).toBe(session);
		expect(t.solves).toHaveLength(1);
	});

	it('claims nothing until the other sessions are loaded', async () => {
		const { t } = await two();
		const back = t.selectSession(t.sessions[0].id);
		expect(t.others).toBeUndefined();
		expect(t.pbs).toBeUndefined();
		expect(t.beaten).toBeUndefined();
		await back;
		await known(t);
		expect(t.pbs?.map((p) => p.index)).toEqual([0]);
	});

	it('when they cannot be read, solves are still saved and only session bests shown', async () => {
		const db = new SlowCubersDb(`state-${++n}`);
		const t = new TimerState(() => db);
		await t.setAccount(null);
		await known(t);
		const table = vi.spyOn(db.solves, 'where').mockImplementation(() => {
			throw new Error('broken');
		});
		await t['loadOthers']();
		table.mockRestore();
		expect(t.others).toBeNull();
		await add(t, 10_000);
		await add(t, 9000);
		expect(t.solves).toHaveLength(2);
		expect(t.pbs).toEqual([]);
		expect(t.beaten).toEqual({ pbs: [], session: ['single'] });
	});
});

describe('sessions', () => {
	// Solves in one millisecond have no order.
	beforeEach(() => {
		let ms = Date.now();
		vi.spyOn(Date, 'now').mockImplementation(() => ++ms);
	});
	afterEach(() => void vi.restoreAllMocks());

	const five = { timeMs: 5000, penalty: 'none', inspectionMs: null } as const;
	const names = (t: TimerState) => t.sessions.map((s) => s.name);
	const here = (t: TimerState) => t.sessions.find((s) => s.id === t.sessionId)?.name;

	/** One solve in Session 1, two in "Two", which is open. */
	async function two(name?: string) {
		const t = await started(name);
		await t.addSolve(five, 'A');
		await t.newSession('Two');
		await t.addSolve(five, 'B');
		await t.addSolve(five, 'C');
		return { t, first: t.sessions[0].id, second: t.sessionId };
	}

	it('clear empties the session, and Undo fills it', async () => {
		const { t, second } = await two();
		const undo = await t.clearSession(second);
		expect(t.solves).toEqual([]);
		expect(here(t)).toBe('Two');
		await vi.waitFor(() => expect(t.others).toHaveLength(1));
		await undo();
		expect(t.solves.map((s) => s.scramble)).toEqual(['B', 'C']);
	});

	it('delete opens the newest other session, and Undo goes back', async () => {
		const { t, second } = await two();
		await t.newSession('Three');
		await t.selectSession(second);
		const undo = await t.deleteSession(second);
		expect(names(t)).toEqual(['Session 1', 'Three']);
		expect(here(t)).toBe('Three');
		expect(JSON.parse(localStorage.getItem('slowcubers:timer-current')!).sessionId).toBe(
			t.sessionId
		);
		await undo();
		expect(names(t)).toEqual(['Session 1', 'Two', 'Three']);
		expect(here(t)).toBe('Two');
		expect(t.solves).toHaveLength(2);
	});

	it('Undo brings an empty session back too, and stays where the user went', async () => {
		const { t, first } = await two();
		await t.newSession('Empty');
		await t.newSession('Newest');
		const empty = t.sessions[2].id;
		await t.selectSession(empty);
		const undo = await t.deleteSession(empty);
		await t.selectSession(first);
		await undo();
		expect(names(t)).toEqual(['Session 1', 'Two', 'Empty', 'Newest']);
		expect(here(t)).toBe('Session 1');
	});

	it('merge opens the session the solves went to, and Undo takes them apart', async () => {
		const { t, first, second } = await two();
		const undo = await t.mergeSession(second, first);
		expect(names(t)).toEqual(['Session 1']);
		expect(t.solves.map((s) => s.scramble)).toEqual(['A', 'B', 'C']);
		await undo();
		expect(here(t)).toBe('Two');
		expect(t.solves.map((s) => s.scramble)).toEqual(['B', 'C']);

		await t.selectSession(first);
		await t.mergeSession(first, second);
		expect(names(t)).toEqual(['Session 1', 'Two']);
		expect(here(t)).toBe('Two');
		expect(t.solves).toHaveLength(3);
	});

	it('moving a solve leaves the session open and counts it once', async () => {
		const { t, first } = await two();
		const undo = await t.moveSolve(t.solves[0], first);
		expect(here(t)).toBe('Two');
		expect(t.solves.map((s) => s.scramble)).toEqual(['C']);
		await vi.waitFor(() => expect(t.others).toHaveLength(2));
		await undo();
		// The other sessions may not be read again yet.
		expect(t.allSolves.map((s) => s.scramble)).toEqual(['A', 'B', 'C']);
		expect(t.solves).toHaveLength(2);
	});

	it('another tab leaves a session that is gone, and its solve is never lost', async () => {
		const name = `state-${++n}`;
		const { t: a, second } = await two(name);
		const [b, c] = [await started(name), await started(name)];
		expect(here(b)).toBe('Two');
		await a.deleteSession(second);
		await vi.waitFor(() => expect(b.stale).toBe(true));
		await b.refresh();
		expect(names(b)).toEqual(['Session 1']);
		expect(here(b)).toBe('Session 1');
		expect(b.solves).toHaveLength(1);

		// This one was still solving.
		await c.addSolve(five, 'D');
		await a.refresh();
		expect(names(a)).toEqual(['Session 1', 'Two']);
		await a.selectSession(second);
		expect(a.solves.map((s) => s.scramble)).toEqual(['D']);
	});

	it('comments are saved clean, and an empty one removes it', async () => {
		const { t } = await two();
		const { clientId } = t.last!;
		await t.setComment(clientId, '  Lucky ');
		expect(t.last).toMatchObject({ comment: 'Lucky', syncedAt: null });
		await t.setComment(clientId, ' ');
		expect(t.last?.comment).toBe('');
	});
});

describe('accounts', () => {
	const result = (timeMs: number) => ({ timeMs, penalty: 'none' as const, inspectionMs: null });
	const times = (t: TimerState) => t.solves.map((s) => s.timeMs);
	let requests: { user: string | null; path: string; body: string }[];
	let a: string;
	let b: string;
	let states: TimerState[];

	/** Every state made here is another tab on the same browser. */
	function tab() {
		const shared = `accounts-${n}`;
		const t = new TimerState(
			(id) => (id ? openMemberDb(id) : openSharedDb(localStorage, shared)),
			(async (path: string, init: RequestInit) => {
				const body = String(init.body ?? '');
				requests.push({ user: new Headers(init.headers).get('x-slowcubers-user'), path, body });
				if (path === '/api/solves/sync') {
					const sent = JSON.parse(body) as { solves: { clientId: string }[] };
					return Response.json({ accepted: sent.solves.map((s) => s.clientId), duplicates: [] });
				}
				return Response.json({ solves: [], clientIds: [], next: null, lastDeletedAt: null });
			}) as unknown as typeof fetch
		);
		states.push(t);
		return t;
	}
	const pushes = () => requests.filter((r) => r.path === '/api/solves/sync');

	beforeEach(() => {
		n++;
		a = `member-a${n}`;
		b = `member-b${n}`;
		requests = [];
		states = [];
	});
	afterEach(async () => {
		// Stops their sync timers.
		for (const t of states) await t.setAccount(null);
	});

	it('logged-out solves go to who logs in; logging out and another member show none of them', async () => {
		const t = tab();
		await t.setAccount(null);
		await t.newSession('Warmup');
		await t.addSolve(result(9000), 'R');

		await t.setAccount(a);
		expect(times(t)).toEqual([9000]);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1', 'Warmup']);
		await vi.waitFor(() => expect(t.syncStatus).toBe('idle'));
		expect(pushes().map((p) => p.user)).toEqual([a]);

		await t.setAccount(null);
		expect(t.solves).toEqual([]);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1']);
		expect(t.syncStatus).toBe('off');

		await t.setAccount(b);
		expect(t.solves).toEqual([]);
		await vi.waitFor(() => expect(t.syncStatus).toBe('idle'));
		expect(pushes()).toHaveLength(1);
		expect(requests.every((r) => r.user === a || r.user === b)).toBe(true);
	});

	it('clears at once on a switch, and a late answer for the previous account is dropped', async () => {
		const t = tab();
		await t.setAccount(a);
		await t.addSolve(result(9000), 'R');
		const late = [t.selectEvent('222'), t.newSession('A only'), t.renameSession(t.sessionId, 'X')];
		const switched = t.setAccount(b);
		expect(t.loaded).toBe(false);
		expect(t.solves).toEqual([]);
		expect(t.sessions).toEqual([]);
		await Promise.all([switched, ...late]);
		expect(t.solves).toEqual([]);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1']);
		expect(t.eventId).toBe('333');
	});

	it('quick switches end on the last account', async () => {
		const t = tab();
		await t.setAccount(a);
		await t.addSolve(result(9000), 'R');
		await Promise.all([t.setAccount(b), t.setAccount(null), t.setAccount(a)]);
		expect(times(t)).toEqual([9000]);
		expect(t.loaded).toBe(true);
	});

	it('exports the solves of the account shown at the end, never of two', async () => {
		const dbs = new Map<string | null, SlowCubersDb>();
		const t = new TimerState((id) => {
			const db = new SlowCubersDb(`export-${n}-${id}`);
			dbs.set(id, db);
			return db;
		});
		n++;
		const five = { timeMs: 5000, penalty: 'none', inspectionMs: null } as const;
		await t.setAccount(null);
		await t.addSolve(five, 'mine');
		const before = dbs.get(null)!;
		const wait = before.transaction.bind(before) as (...args: unknown[]) => unknown;
		// The switch comes while the file is being read.
		vi.spyOn(before, 'transaction').mockImplementationOnce((async (...args: unknown[]) => {
			const rows = await wait(...args);
			t['account'] = {
				userId: 'b',
				db: new SlowCubersDb(`other-${n}`),
				loading: Promise.resolve()
			};
			return rows;
		}) as never);
		expect((await t.exportFile()).count).toBe(0);
	});

	it('saves a solve for the account shown when it finished', async () => {
		const t = tab();
		await t.setAccount(a);
		const before = t.addSolve(result(1000), 'R');
		const switched = t.setAccount(b);
		const during = t.addSolve(result(2000), 'R');
		await Promise.all([before, switched, during]);
		expect(times(t)).toEqual([2000]);
		await t.setAccount(a);
		expect(times(t)).toEqual([1000]);
	});

	it('saves and shows a solve finished during start-up', async () => {
		localStorage.setItem('slowcubers:timer-current', JSON.stringify({ eventId: '333' }));
		const t = tab();
		const starting = t.setAccount(null);
		await Promise.all([starting, t.addSolve(result(3000), 'R')]);
		expect(times(t)).toEqual([3000]);
	});

	it('falls back to the default session when the remembered one is not in this account', async () => {
		const t = tab();
		await t.setAccount(a);
		await t.selectEvent('222');
		await t.newSession('Mine');
		await t.setAccount(b);
		expect(t.eventId).toBe('222');
		expect(t.sessionId).toBe('222:default');
	});

	it('Undo after a switch restores the solve in its own account', async () => {
		const t = tab();
		await t.setAccount(a);
		const s = await t.addSolve(result(9000), 'R');
		await t.remove(s.clientId);
		await t.setAccount(b);
		await t.restore(s.clientId);
		expect(t.solves).toEqual([]);
		await t.setAccount(a);
		expect(times(t)).toEqual([9000]);
	});

	it('Undo of a deleted session after a switch works in its own account only', async () => {
		const t = tab();
		await t.setAccount(a);
		await t.newSession('Two');
		await t.addSolve(result(9000), 'R');
		const undo = await t.deleteSession(t.sessionId);
		await t.setAccount(b);
		await undo();
		expect(t.solves).toEqual([]);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1']);
		await t.setAccount(a);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1', 'Two']);
		await t.selectSession(t.sessions[1].id);
		expect(times(t)).toEqual([9000]);
	});

	it('Undo of a deleted session still works when a login moved it', async () => {
		const t = tab();
		await t.setAccount(null);
		await t.newSession('Two');
		await t.addSolve(result(9000), 'R');
		const undo = await t.deleteSession(t.sessionId);
		await t.setAccount(a);
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1']);
		await undo();
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1', 'Two']);
		expect(times(t)).toEqual([9000]);
	});

	it('a deleted session is not sent to the server while Undo is offered', async () => {
		const t = tab();
		await t.setAccount(a);
		await t.addSolve(result(9000), 'R');
		await vi.waitFor(() => expect(t.syncStatus).toBe('idle'));
		const schedule = vi.spyOn(t['sync']!, 'schedule');
		const undo = await t.clearSession(t.sessionId);
		expect(schedule.mock.lastCall![0]).toBeGreaterThan(UNDO_MS);
		await undo();
		expect(schedule.mock.lastCall).toEqual([undefined]);
	});

	it('Undo still works when a login moved the deleted solve', async () => {
		const t = tab();
		await t.setAccount(null);
		const s = await t.addSolve(result(9000), 'R');
		await t.remove(s.clientId);
		await t.setAccount(a);
		await t.restore(s.clientId);
		expect(times(t)).toEqual([9000]);
	});
});
