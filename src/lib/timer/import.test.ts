import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SlowCubersDb, deleteSession, deleteSolve, listSessions, listSolves } from './db.ts';
import { ImportError, importSolves, parseImport } from './import.ts';

const cstimer = (over: Record<string, unknown> = {}) =>
	JSON.stringify({
		session1: [
			[[0, 12_340], "R U R'", '', 1_700_000_000],
			[[2000, 10_000], 'F2', 'nice', 1_700_000_100],
			[[-1, 9_000], 'B', '', 1_700_000_100]
		],
		session2: [[[0, 3_210], 'U R', '', 1_700_000_200]],
		session3: [[[0, 1_500], 'x', '', 1_700_000_300]],
		session4: [],
		properties: {
			sessionData: JSON.stringify({
				1: { name: 'Main', opt: {}, rank: 1 },
				2: { name: 2, opt: { scrType: '222so' }, rank: 2 },
				3: { name: 'PLL time attack', opt: { scrType: 'pll' }, rank: 3 }
			})
		},
		...over
	});

const HEAD = 'Puzzle,Category,Time(millis),Date(millis),Scramble,Penalty,Comment\n';
let n = 0;
const db = () => new SlowCubersDb(`import-${++n}`);

describe('parseImport: csTimer', () => {
	it('reads sessions, penalties and dates', () => {
		const p = parseImport(cstimer(), '333');
		expect(p.source).toBe('csTimer');
		expect(p.sessions.map((s) => [s.eventId, s.name, s.solves.length])).toEqual([
			['333', 'Main', 3],
			['222', 'csTimer 2', 1]
		]);
		const [a, b, c] = p.sessions[0].solves;
		expect(a).toMatchObject({ timeMs: 12_340, penalty: 'none', scramble: "R U R'" });
		// The raw time is stored without the +2.
		expect(b).toMatchObject({ timeMs: 10_000, penalty: 'plus2' });
		expect(c).toMatchObject({ timeMs: 9_000, penalty: 'dnf' });
		expect(a.createdAt).toBe(1_700_000_000_000);
		// Same second in the file: the order is kept.
		expect(c.createdAt).toBeGreaterThan(b.createdAt);
	});

	it('skips and names what SlowCubers does not have', () => {
		expect(parseImport(cstimer(), '333').skipped).toEqual([{ name: 'PLL time attack', count: 1 }]);
	});

	it('accepts sessions stored as strings and rows it cannot read', () => {
		const p = parseImport(
			cstimer({ session1: JSON.stringify([[[0, 5000], 'R', '', 1_700_000_000], 'junk', null]) }),
			'333'
		);
		expect(p.sessions[0].solves).toHaveLength(1);
		expect(p.unreadable).toBe(2);
	});

	it('turns FMC results into moves', () => {
		const p = parseImport(
			JSON.stringify({
				session1: [
					[[0, 28_000], 'R', '', 1_700_000_000],
					[[0, 28_310], 'R', '', 1_700_000_001]
				],
				properties: { sessionData: { 1: { name: 'FM', opt: { scrType: '333fm' } } } }
			}),
			'333'
		);
		expect(p.sessions[0]).toMatchObject({ eventId: '333fm' });
		expect(p.sessions[0].solves.map((s) => s.timeMs)).toEqual([2800]);
		expect(p.unreadable).toBe(1);
	});
});

describe('parseImport: FMC results csTimer has and SlowCubers does not', () => {
	const fm = (rows: unknown[]) =>
		parseImport(
			JSON.stringify({
				session1: rows,
				properties: { sessionData: { 1: { name: 'FM', opt: { scrType: '333fm' } } } }
			}),
			'333'
		).sessions[0].solves;

	it('drops the +2', () => {
		const solves = fm([
			[[2000, 28_000], 'R', '', 1_700_000_000],
			[[4000, 30_000], 'R', '', 1_700_000_001]
		]);
		expect(solves.map((s) => [s.timeMs, s.penalty])).toEqual([
			[2800, 'none'],
			[3000, 'none']
		]);
	});

	it('reads the moves of a DNF, under the id it always had', () => {
		const [dnf, noTime] = fm([
			[[-1, 28_000], 'R', '', 1_700_000_000],
			[[-1, 0], 'R', '', 1_700_000_001]
		]);
		expect(dnf).toMatchObject({ timeMs: 2800, penalty: 'dnf' });
		expect(dnf.clientId).toBe('9a29a7ff-07b4-4c23-88ee-43c28e2bf165');
		expect(noTime).toMatchObject({ timeMs: 0, penalty: 'dnf' });
	});
});

describe('parseImport: comments', () => {
	it('keeps those of csTimer, cut to 200 characters', () => {
		const row = (comment: unknown, i: number) => [[0, 5000], 'R', comment, 1_700_000_000 + i];
		const rows = [' nice ', '', null, 'x'.repeat(300), `${'x'.repeat(199)}😀`].map(row);
		const [session] = parseImport(JSON.stringify({ session1: rows }), '333').sessions;
		expect(session.solves.map((s) => s.comment)).toEqual([
			'nice',
			undefined,
			undefined,
			'x'.repeat(200),
			'x'.repeat(199)
		]);
		expect(session.solves[1]).not.toHaveProperty('comment');
	});

	it('keeps those of a Twisty Timer backup', () => {
		const p = parseImport(
			HEAD +
				'"333";"Normal";"12340";"1700000000000";"R U";"0";"said "hi"; ok"\n' +
				'"333";"Normal";"12000";"1700000001000";"F2";"0";""\n',
			'333'
		);
		expect(p.sessions[0].solves.map((s) => s.comment)).toEqual(['said "hi"; ok', undefined]);
	});

	it('are stored, and do not change the id', async () => {
		const file = (comment: string) =>
			parseImport(JSON.stringify({ session1: [[[0, 5000], 'R', comment, 1_700_000_000]] }), '333');
		const d = db();
		await importSolves(d, file('nice'));
		expect((await d.solves.toArray()).map((s) => s.comment)).toEqual(['nice']);
		expect(await importSolves(d, file('other'))).toEqual({ added: 0, duplicates: 1 });
	});
});

describe('parseImport: Twisty Timer', () => {
	it('reads a backup and takes the +2 out of the time', () => {
		const p = parseImport(
			HEAD +
				'"333";"Normal";"12340";"1700000000000";"R U";"0";""\n' +
				'"333";"Normal";"12000";"1700000001000";"F2";"1";""\n' +
				'"333";"OH";"20000";"1700000002000";"L";"2";""\n' +
				'"mega";"Normal";"60000";"1700000003000";"R++ D++\nU";"0";"said "hi"; ok"\n' +
				'"fto";"Normal";"9000";"1700000004000";"R";"0";""\n',
			'222'
		);
		expect(p.source).toBe('Twisty Timer');
		expect(p.sessions.map((s) => [s.eventId, s.name, s.solves.length])).toEqual([
			['333', 'Twisty Timer', 2],
			['333oh', 'Twisty Timer OH', 1],
			['minx', 'Twisty Timer', 1]
		]);
		expect(p.sessions[0].solves[1]).toMatchObject({ timeMs: 10_000, penalty: 'plus2' });
		expect(p.sessions[1].solves[0].penalty).toBe('dnf');
		expect(p.sessions[2].solves[0].scramble).toBe('R++ D++\nU');
		expect(p.skipped).toEqual([{ name: 'fto', count: 1 }]);
	});

	it('reads the one-puzzle export into the current event', () => {
		const p = parseImport(
			'"1:05.43";"R U";"2023-11-14T22:13:20.000Z"\n"9.87";"F";"2023-11-14T22:14:20.000Z";"DNF"\n',
			'555'
		);
		expect(p.sessions).toHaveLength(1);
		expect(p.sessions[0].eventId).toBe('555');
		expect(p.sessions[0].solves[0]).toMatchObject({
			timeMs: 65_430,
			createdAt: 1_700_000_000_000
		});
		expect(p.sessions[0].solves[1].penalty).toBe('dnf');
	});
});

describe('parseImport: refusals', () => {
	it.each(['', '   ', 'hello world', '{"a":1}', '[]', '{bad json', HEAD])('refuses %j', (text) => {
		expect(() => parseImport(text, '333')).toThrow(ImportError);
	});
});

describe('importSolves', () => {
	it('adds sessions and solves once, however often the file is imported', async () => {
		const d = db();
		const parsed = parseImport(cstimer(), '333');
		expect(await importSolves(d, parsed)).toEqual({ added: 4, duplicates: 0 });
		const sessions = await listSessions(d, '333');
		expect(sessions.map((s) => s.name)).toEqual(['Main']);
		const solves = await listSolves(d, '333', sessions[0].id);
		expect(solves.map((s) => s.timeMs)).toEqual([12_340, 10_000, 9_000]);
		expect(solves[0]).toMatchObject({ source: 'import', syncedAt: null });
		expect(solves[0].clientId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-/);

		expect(await importSolves(d, parseImport(cstimer(), '333'))).toEqual({
			added: 0,
			duplicates: 4
		});
	});

	it('adds only the new solves of a newer backup, and leaves deleted ones deleted', async () => {
		const d = db();
		await importSolves(d, parseImport(cstimer(), '333'));
		const [session] = await listSessions(d, '333');
		const [first] = await listSolves(d, '333', session.id);
		await deleteSolve(d, first.clientId);
		const newer = cstimer({
			session2: [
				[[0, 3_210], 'U R', '', 1_700_000_200],
				[[0, 3_000], 'U2', '', 1_700_000_400]
			]
		});
		expect(await importSolves(d, parseImport(newer, '333'))).toEqual({ added: 1, duplicates: 4 });
		expect(await listSolves(d, '333', session.id)).toHaveLength(2);
	});

	it('brings a deleted session back when a newer backup adds to it', async () => {
		const d = db();
		await importSolves(d, parseImport(cstimer(), '333'));
		const [session] = await listSessions(d, '333');
		await deleteSession(d, session);
		await importSolves(d, parseImport(cstimer(), '333'));
		expect(await listSessions(d, '333')).toEqual([]);
		const newer = cstimer({ session1: [[[0, 7_000], 'U R', '', 1_700_009_000]] });
		expect(await importSolves(d, parseImport(newer, '333'))).toMatchObject({ added: 1 });
		expect((await listSessions(d, '333')).map((s) => s.name)).toEqual(['Main']);
		expect((await listSolves(d, '333', session.id)).map((s) => s.timeMs)).toEqual([7_000]);
	});

	it('keeps identical solves within one file', async () => {
		const row = [[0, 5000], '', '', 1_700_000_000];
		const parsed = parseImport(JSON.stringify({ session1: [row, row], properties: {} }), '333');
		expect(await importSolves(db(), parsed)).toEqual({ added: 2, duplicates: 0 });
	});
});
