import { describe, expect, it } from 'vitest';
import { changeChoice, pickedOf, readChoice, saveChoice, withPicked } from './practice-choice.ts';
import { ALG_SETS, findSet } from './sets.ts';

const pll = findSet('pll')!;
const stored = (value: string | null) => ({ getItem: () => value });

describe('the saved choice', () => {
	it('starts with the first set and every case', () => {
		const choice = readChoice(stored(null));
		expect(choice).toEqual({ set: 'oll', picks: {} });
		for (const set of ALG_SETS) expect(pickedOf(choice, set)).toHaveLength(set.cases.length);
	});

	it.each(['nonsense', '7', '[]', '{"set":5,"picks":"x"}', '{"set":"zbll","picks":{"pll":{}}}'])(
		'falls back when %s is saved',
		(value) => {
			expect(readChoice(stored(value))).toEqual({ set: 'oll', picks: {} });
		}
	);

	it('drops cases it does not know, and a set left without any has all of them', () => {
		const value = JSON.stringify({
			set: 'pll',
			picks: { pll: ['pll-t', 'pll-gone', 'pll-ua', 3], oll: ['pll-t'], zbll: ['zbll-1'] }
		});
		const choice = readChoice(stored(value));
		expect(choice).toEqual({ set: 'pll', picks: { pll: ['pll-ua', 'pll-t'] } });
		expect(pickedOf(choice, findSet('oll')!)).toHaveLength(57);
	});

	it('is kept per set', () => {
		let saved: string | null = null;
		const storage = { getItem: () => saved, setItem: (_: string, v: string) => void (saved = v) };
		const one = withPicked(readChoice(storage), pll, ['pll-t']);
		saveChoice(withPicked(one, findSet('f2l')!, ['f2l-1', 'f2l-2']), storage);
		const read = readChoice(storage);
		expect(pickedOf(read, pll)).toEqual(['pll-t']);
		expect(pickedOf(read, findSet('f2l')!)).toEqual(['f2l-1', 'f2l-2']);
		const all = pll.cases.map((c) => c.id);
		expect(withPicked(read, pll, all).picks).toEqual({ f2l: ['f2l-1', 'f2l-2'] });
	});

	it('takes an empty pick as nothing saved', () => {
		const none = { set: 'pll' as const, picks: { pll: [] } };
		expect(pickedOf(none, pll)).toHaveLength(21);
		expect(withPicked({ set: 'pll', picks: { pll: ['pll-t'] } }, pll, []).picks).toEqual({});
	});

	it('keeps what another tab saved since', () => {
		let saved: string | null = null;
		const storage = { getItem: () => saved, setItem: (_: string, v: string) => void (saved = v) };
		const held = readChoice(storage);
		saveChoice(withPicked(held, findSet('f2l')!, ['f2l-1']), storage);
		const next = changeChoice(held, (c) => withPicked(c, pll, ['pll-t']), storage);
		expect(next.picks).toEqual({ f2l: ['f2l-1'], pll: ['pll-t'] });
		expect(readChoice(storage)).toEqual(next);
	});

	it('goes on with what the page has when nothing can be saved', () => {
		const blocked = () => {
			throw new Error('blocked');
		};
		const storage = { getItem: blocked, setItem: blocked };
		const held = { set: 'pll' as const, picks: { pll: ['pll-t'] } };
		const next = changeChoice(held, (c) => ({ ...c, set: 'oll' as const }), storage);
		expect(next).toEqual({ set: 'oll', picks: { pll: ['pll-t'] } });
	});

	it('survives a storage that refuses', () => {
		const blocked = () => {
			throw new Error('blocked');
		};
		expect(readChoice({ getItem: blocked }).set).toBe('oll');
		expect(() => saveChoice({ set: 'oll', picks: {} }, { setItem: blocked })).not.toThrow();
	});
});
