import { beforeEach, describe, expect, it } from 'vitest';
import { LEGACY_KEY, SlowCubersDb } from '#lib/timer/db.ts';
import { parseImport } from '#lib/timer/import.ts';
import { DEFAULT_SETTINGS, TimerState, readSettings } from './timer.svelte.ts';

let n = 0;

function make() {
	const name = `state-${++n}`;
	return new TimerState(() => new SlowCubersDb(name));
}

beforeEach(() => localStorage.clear());

describe('TimerState', () => {
	it('migrates, loads, records, edits and deletes solves', async () => {
		localStorage.setItem(
			LEGACY_KEY,
			JSON.stringify([{ id: 'x', event: '333', scramble: 'R', ms: 9000, penalty: '+2', at: 1 }])
		);
		const t = make();
		await Promise.all([t.init(), t.init()]);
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
		const t = make();
		await t.init();
		await t.selectEvent('222');
		await t.newSession('Warmup');
		expect(t.sessions.map((s) => s.name)).toEqual(['Session 1', 'Warmup']);
		await t.renameSession(t.sessionId, 'Main');
		expect(t.sessions.map((s) => s.name)).toContain('Main');
		await t.addSolve({ timeMs: 3000, penalty: 'none', inspectionMs: null }, 'R');

		const saved = JSON.parse(localStorage.getItem('slowcubers:timer-current') ?? '{}');
		expect(saved.eventId).toBe('222');

		expect(t.settings.hideTime).toBe(false);
		t.saveSettings({ inspection: false, hideTime: true });
		expect(JSON.parse(localStorage.getItem('slowcubers:timer-settings') ?? '{}').inspection).toBe(
			false
		);

		const again = new TimerState(() => new SlowCubersDb(`state-${n}`));
		await again.init();
		expect(again.eventId).toBe('222');
		expect(again.solves).toHaveLength(1);
		expect(again.settings.inspection).toBe(false);
		expect(again.settings.hideTime).toBe(true);
	});

	it('throws when used before init', async () => {
		await expect(make().selectSession('x')).rejects.toThrow(/init/);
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
		const t = make();
		await t.init();
		t.saveSettings({ panel: false });
		const again = make();
		await again.init();
		expect(again.settings.panel).toBe(false);
	});

	it('imports a file and opens the session it went to', async () => {
		const t = make();
		await t.init();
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
