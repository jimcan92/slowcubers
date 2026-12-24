import { stateBefore } from './cube.ts';
import { F2L_CASES } from './data/f2l.ts';
import { OLL_CASES } from './data/oll.ts';
import { PLL_CASES } from './data/pll.ts';
import { OLL2_CASES, PLL2_CASES } from './data/two-look.ts';

export type AlgSetId = 'oll' | 'pll' | 'f2l' | 'oll2' | 'pll2';

export interface AlgCase {
	/** Unique over all sets. Stored with practice times, so it must never change. */
	id: string;
	set: AlgSetId;
	name: string;
	group: string;
	/** One to four, the main one first. */
	algs: string[];
}

export interface AlgSet {
	id: AlgSetId;
	label: string;
	name: string;
	cases: AlgCase[];
}

export const ALG_SETS: AlgSet[] = [
	{ id: 'oll', label: 'OLL', name: 'Orient the last layer', cases: OLL_CASES },
	{ id: 'pll', label: 'PLL', name: 'Permute the last layer', cases: PLL_CASES },
	{ id: 'f2l', label: 'F2L', name: 'First two layers, front-right slot', cases: F2L_CASES },
	{
		id: 'oll2',
		label: '2-look OLL',
		name: 'Orient the last layer in two steps',
		cases: OLL2_CASES
	},
	{
		id: 'pll2',
		label: '2-look PLL',
		name: 'Permute the last layer in two steps',
		cases: PLL2_CASES
	}
];

export function findSet(id: string): AlgSet | undefined {
	return ALG_SETS.find((s) => s.id === id);
}

export function findCase(id: string): AlgCase | undefined {
	for (const set of ALG_SETS) {
		const found = set.cases.find((c) => c.id === id);
		if (found) return found;
	}
	return undefined;
}

/** What the picture of a case shows: the cube from which its main algorithm gives a solved one. */
export function caseState(c: AlgCase): string {
	return stateBefore(c.algs[0]);
}
