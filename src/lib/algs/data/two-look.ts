import type { AlgCase } from '../sets.ts';
import { OLL_CASES } from './oll.ts';
import { PLL_CASES } from './pll.ts';

/** The algorithms of a full OLL or PLL case that is also a two-look case. */
function algsOf(id: string): string[] {
	const found = [...OLL_CASES, ...PLL_CASES].find((c) => c.id === id);
	if (!found) throw new Error(`No such case: ${id}`);
	return found.algs;
}

const edges = (id: string, name: string, algs: string[]): AlgCase => ({
	id,
	set: 'oll2',
	name,
	group: 'Edges',
	algs
});

const corners = (id: string, name: string, ollId: string): AlgCase => ({
	id,
	set: 'oll2',
	name,
	group: 'Corners',
	algs: algsOf(ollId)
});

const pll = (id: string, name: string, group: string, pllId: string): AlgCase => ({
	id,
	set: 'pll2',
	name,
	group,
	algs: algsOf(pllId)
});

/** Two-look OLL: first the edges (the corners do not matter yet), then the corners. */
export const OLL2_CASES: AlgCase[] = [
	edges('oll2-dot', 'Dot', ["F R U R' U' F' f R U R' U' f'"]),
	edges('oll2-line', 'Line', ["F R U R' U' F'"]),
	edges('oll2-l', 'L', ["f R U R' U' f'", "y2 F U R U' R' F'"]),
	corners('oll2-sune', 'Sune', 'oll-27'),
	corners('oll2-antisune', 'Antisune', 'oll-26'),
	corners('oll2-h', 'H', 'oll-21'),
	corners('oll2-pi', 'Pi', 'oll-22'),
	corners('oll2-headlights', 'Headlights', 'oll-23'),
	corners('oll2-t', 'T', 'oll-24'),
	corners('oll2-bowtie', 'Bowtie', 'oll-25')
];

/** Two-look PLL: first the corners (the edges do not matter yet), then the edges. */
export const PLL2_CASES: AlgCase[] = [
	pll('pll2-adjacent', 'Adjacent swap', 'Corners', 'pll-t'),
	pll('pll2-diagonal', 'Diagonal swap', 'Corners', 'pll-y'),
	pll('pll2-ua', 'Ua perm', 'Edges', 'pll-ua'),
	pll('pll2-ub', 'Ub perm', 'Edges', 'pll-ub'),
	pll('pll2-h', 'H perm', 'Edges', 'pll-h'),
	pll('pll2-z', 'Z perm', 'Edges', 'pll-z')
];
