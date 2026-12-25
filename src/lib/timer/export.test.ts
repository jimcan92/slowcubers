import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
	SlowCubersDb,
	deleteSolve,
	defaultSessionId,
	saveSolve,
	type StoredSession,
	type StoredSolve
} from './db.ts';
import { EVENTS } from './events.ts';
import { csTimerFile, exportName } from './export.ts';
import { importSolves, parseImport } from './import.ts';

const T = 1_700_000_000_000;
let n = 0;

function solve(over: Partial<StoredSolve> = {}): StoredSolve {
	const eventId = over.eventId ?? '333';
	return {
		clientId: crypto.randomUUID(),
		eventId,
		sessionId: defaultSessionId(eventId),
		timeMs: 12_345,
		penalty: 'none',
		inspectionMs: null,
		scramble: "R U R'",
		source: 'timer',
		createdAt: T + 1000 * ++n + 321,
		syncedAt: null,
		deleted: false,
		...over
	};
}

const session = (id: string, eventId: string, name: string, createdAt = T): StoredSession => ({
	id,
	eventId,
	name,
	createdAt
});

/** What must be the same after a trip through the file. */
const content = (s: Pick<StoredSolve, 'timeMs' | 'penalty' | 'scramble' | 'comment'>) => [
	s.timeMs,
	s.penalty,
	s.scramble,
	s.comment
];

const read = (solves: StoredSolve[], sessions: StoredSession[] = []) =>
	parseImport(csTimerFile(solves, sessions), '333');

describe('csTimerFile', () => {
	it('is what csTimer reads', () => {
		const at = T + 999;
		const file = JSON.parse(
			csTimerFile(
				[
					solve({ createdAt: at + 1000, penalty: 'plus2', timeMs: 10_000, comment: 'nice' }),
					solve({ createdAt: at }),
					solve({ eventId: '222', sessionId: 'two', penalty: 'dnf', timeMs: 0, createdAt: at })
				],
				[session('333:default', '333', 'Main'), session('two', '222', 'Ortega')]
			)
		);
		expect(file.session1).toEqual([
			[[0, 12_345], "R U R'", '', T / 1000],
			[[2000, 10_000], "R U R'", 'nice', T / 1000 + 1]
		]);
		expect(file.session2).toEqual([[[-1, 0], "R U R'", '', T / 1000]]);
		expect(JSON.parse(file.properties.sessionData)).toEqual({
			1: { name: 'Main', opt: {} },
			2: { name: 'Ortega', opt: { scrType: '222so' } }
		});
		expect(file.properties.sessionN).toBe(15);
	});

	it('names the event only where two events share a name', () => {
		const solves = [
			solve(),
			solve({ eventId: '222' }),
			solve({ sessionId: 'a', createdAt: T }),
			solve({ sessionId: 'b', createdAt: T })
		];
		const sessions = [
			session('a', '333', 'OLL', T + 1),
			session('b', '333', 'OLL', T + 2),
			session('empty', '444', 'OLL')
		];
		expect(read(solves, sessions).sessions.map((s) => s.name)).toEqual([
			'OLL',
			'OLL',
			'Session 1 (3x3)',
			'Session 1 (2x2)'
		]);
	});

	it('tells csTimer when there are more sessions than it shows', () => {
		const solves = Array.from({ length: 20 }, (_, i) => solve({ sessionId: `s${i}` }));
		expect(JSON.parse(csTimerFile(solves, [])).properties.sessionN).toBe(20);
	});

	it.each(EVENTS.map((e) => e.id))('is read back the same: %s', (eventId) => {
		const time = eventId === '333fm' ? 2800 : 75_431;
		const solves = [
			solve({ eventId, timeMs: time, scramble: 'R++ D++\nU' }),
			solve({ eventId, timeMs: time, penalty: 'dnf', comment: 'pop "x"; \n😀' }),
			solve({ eventId, timeMs: 0, penalty: 'dnf', scramble: '' }),
			...(eventId === '333fm' ? [] : [solve({ eventId, timeMs: time, penalty: 'plus2' })])
		];
		const parsed = read(solves);
		expect(parsed).toMatchObject({ skipped: [], unreadable: 0 });
		expect(parsed.sessions.map((s) => s.eventId)).toEqual([eventId]);
		expect(parsed.sessions[0].solves.map(content)).toEqual(solves.map(content));
		expect(parsed.sessions[0].solves.map((s) => s.createdAt)).toEqual(
			solves.map((s) => Math.floor(s.createdAt / 1000) * 1000)
		);
	});
});

describe('importing an own file', () => {
	async function filled(solves: StoredSolve[]) {
		const db = new SlowCubersDb(`export-${++n}`);
		await db.solves.bulkAdd(solves);
		return db;
	}

	it('adds nothing where the solves were made', async () => {
		const at = T + 5000;
		const twin = { createdAt: at, timeMs: 5000 };
		const solves = [
			solve(),
			solve({ penalty: 'plus2' }),
			solve({ penalty: 'dnf', timeMs: 0 }),
			// What the server makes of it.
			solve({ penalty: 'dnf', timeMs: 1 }),
			solve({ scramble: ' R \n' }),
			solve(twin),
			solve({ ...twin, createdAt: at + 1 }),
			solve({ eventId: '333fm', timeMs: 2800 }),
			// Older imports gave FMC a +2, and a DNF its seconds.
			solve({ eventId: '333fm', timeMs: 2900, penalty: 'plus2' }),
			solve({ eventId: '333fm', timeMs: 28_000, penalty: 'dnf' })
		];
		const db = await filled(solves);
		expect(await importSolves(db, read(solves))).toEqual({ added: 0, duplicates: solves.length });
		expect(await db.solves.count()).toBe(solves.length);
	});

	it('adds all of them elsewhere, once', async () => {
		const solves = [solve(), solve({ penalty: 'dnf', timeMs: 0 }), solve({ eventId: 'minx' })];
		const db = await filled([]);
		expect(await importSolves(db, read(solves))).toEqual({ added: 3, duplicates: 0 });
		expect(await importSolves(db, read(solves))).toEqual({ added: 0, duplicates: 3 });
		// Exported again from there, too.
		expect(await importSolves(db, read(await db.solves.toArray()))).toEqual({
			added: 0,
			duplicates: 3
		});
	});

	it('takes one solve for one: a twin that is missing here is added', async () => {
		const one = solve({ createdAt: T });
		const db = await filled([one]);
		const both = [one, solve({ createdAt: T + 1 })];
		expect(await importSolves(db, read(both))).toEqual({ added: 1, duplicates: 1 });
		expect(await importSolves(db, read(both))).toEqual({ added: 0, duplicates: 2 });
	});

	it.each([
		['time', { timeMs: 12_346 }],
		['scramble', { scramble: 'F' }],
		['second', { createdAt: T + 1000 }],
		['event', { eventId: '333oh' }]
	] as const)('adds a solve with another %s', async (_, other) => {
		const db = await filled([solve({ createdAt: T, ...other })]);
		expect(await importSolves(db, read([solve({ createdAt: T })]))).toEqual({
			added: 1,
			duplicates: 0
		});
	});

	it('knows a solve again whose penalty was changed after the export', async () => {
		const made = solve({ createdAt: T });
		const db = await filled([{ ...made, penalty: 'plus2' }]);
		expect(await importSolves(db, read([made]))).toEqual({ added: 0, duplicates: 1 });
		expect((await db.solves.toArray()).map((s) => s.penalty)).toEqual(['plus2']);
	});

	it('leaves a deleted solve deleted', async () => {
		const db = await filled([]);
		const made = await saveSolve(db, solve());
		await deleteSolve(db, made.clientId);
		expect(await importSolves(db, read([made]))).toEqual({ added: 0, duplicates: 1 });
	});

	it('does not count solves that belong to another account', async () => {
		const made = solve();
		const db = await filled([made]);
		db.shows = () => false;
		expect(await importSolves(db, read([made]))).toEqual({ added: 1, duplicates: 0 });
	});

	it('stays fast with 30,000 solves', async () => {
		const solves = Array.from({ length: 30_000 }, (_, i) => solve({ createdAt: T + i * 1000 }));
		const db = await filled(solves);
		const parsed = read(solves);
		const start = performance.now();
		expect(await importSolves(db, parsed)).toEqual({ added: 0, duplicates: 30_000 });
		// A search through all solves for each one would take minutes.
		expect(performance.now() - start).toBeLessThan(10_000);
	}, 60_000);
});

it('exportName has the date of the device', () => {
	expect(exportName(new Date(2026, 0, 5, 23, 59))).toBe('slowcubers-2026-01-05.txt');
});
