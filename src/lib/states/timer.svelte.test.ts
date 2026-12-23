import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openMemberDb, openSharedDb } from '#lib/timer/accounts.ts';
import { LEGACY_KEY, SlowCubersDb } from '#lib/timer/db.ts';
import { parseImport } from '#lib/timer/import.ts';
import { DEFAULT_SETTINGS, TimerState, readSettings } from './timer.svelte.ts';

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
