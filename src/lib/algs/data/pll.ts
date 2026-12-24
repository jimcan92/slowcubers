import type { AlgCase } from '../sets.ts';

/**
 * The algorithms come from Twisty Timer (GPL-3.0).
 * The first algorithm of a case defines its picture; the tests prove the others solve the same one.
 */
export const PLL_CASES: AlgCase[] = [
	{
		id: 'pll-ua',
		set: 'pll',
		name: 'Ua perm',
		group: 'Edges only',
		algs: [
			"R2 U' R' U' R U R U R U' R",
			"y2 R U' R U R U R U' R' U' R2",
			"M2 U M' U2 M U M2",
			"y2 M2 U M U2 M' U M2"
		]
	},
	{
		id: 'pll-ub',
		set: 'pll',
		name: 'Ub perm',
		group: 'Edges only',
		algs: [
			"R' U R' U' R' U' R' U R U R2",
			"y2 M2 U' M U2 M' U' M2",
			"y2 R2 U R U R' U' R' U' R' U R'",
			"M2 U' M' U2 M U' M2"
		]
	},
	{
		id: 'pll-h',
		set: 'pll',
		name: 'H perm',
		group: 'Edges only',
		algs: ['M2 U M2 U2 M2 U M2', "M2 U' M2 U2 M2 U' M2", 'R2 U2 R U2 R2 U2 R2 U2 R U2 R2']
	},
	{
		id: 'pll-z',
		set: 'pll',
		name: 'Z perm',
		group: 'Edges only',
		algs: [
			"M2 U M2 U M' U2 M2 U2 M'",
			"y M2 U' M2 U' M' U2 M2 U2 M'",
			"M' U' M2 U' M2 U' M' U2 M2",
			"R' U' R2 U R U R' U' R U R U' R U' R'"
		]
	},
	{
		id: 'pll-aa',
		set: 'pll',
		name: 'Aa perm',
		group: 'Adjacent corners',
		algs: [
			"R' F R' B2 R F' R' B2 R2",
			"x' R' D R' U2 R D' R' U2 R2 x",
			"x R' U R' D2 R U' R' D2 R2 x'",
			"l' U R' D2 R U' R' D2 R2 x'"
		]
	},
	{
		id: 'pll-ab',
		set: 'pll',
		name: 'Ab perm',
		group: 'Adjacent corners',
		algs: [
			"R B' R F2 R' B R F2 R2",
			"x R D' R U2 R' D R U2 R2 x'",
			"x' R U' R D2 R' U R D2 R2 x",
			"y' x R2 D2 R U R' D2 R U' R x'"
		]
	},
	{
		id: 'pll-f',
		set: 'pll',
		name: 'F perm',
		group: 'Adjacent corners',
		algs: [
			"R' U R U' R2 F' U' F U R F R' F' R2 U'",
			"R' U R U' R2 y' R' U' R U y x R U R' U' R2 x'",
			"y R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
			"y' L U F L' U' L U L F' L2 U L U L' U' L U' L'"
		]
	},
	{
		id: 'pll-ga',
		set: 'pll',
		name: 'Ga perm',
		group: 'Adjacent corners',
		algs: [
			"R2 U R' U R' U' R U' R2 D U' R' U R D'",
			"R2 u R' U R' U' R u' R2 y' R' U R",
			"y F2 D R' U R' U' R D' F2 L' U L"
		]
	},
	{
		id: 'pll-gb',
		set: 'pll',
		name: 'Gb perm',
		group: 'Adjacent corners',
		algs: [
			"R' U' R y R2 u R' U R U' R u' R2",
			"R' U' R U D' R2 U R' U R U' R U' R2 D",
			"y F' U' F R2 u R' U R U' R u' R2",
			"R' d' F R2 u R' U R U' R u' R2"
		]
	},
	{
		id: 'pll-gc',
		set: 'pll',
		name: 'Gc perm',
		group: 'Adjacent corners',
		algs: [
			"y R2 u' R U' R U R' u R2 y R U' R'",
			"y R2 u' R U' R U R' u R2 B U' B'",
			"y R2 U' R U' R U R' U R2 D' U R U' R' D",
			"y R2 D' F U' F U F' D R2 B U' B'"
		]
	},
	{
		id: 'pll-gd',
		set: 'pll',
		name: 'Gd perm',
		group: 'Adjacent corners',
		algs: [
			"y2 R U R' y' R2 u' R U' R' U R' u R2",
			"y2 R U R' F2 D' L U' L' U L' D F2",
			"y2 L U2 L' U F' L' U' L U L F U L' U' L' U L",
			"y2 l2 U' L2 U' F2 L' U' R U2 L' U l x'"
		]
	},
	{
		id: 'pll-ja',
		set: 'pll',
		name: 'Ja perm',
		group: 'Adjacent corners',
		algs: [
			"B' U F' U2 B U' B' U2 F B U'",
			"y R' U L' U2 R U' R' U2 R L",
			"y' L' U R' U2 L U' L' U2 R L",
			"y' L' U R' z R2 U R' U' R2 U D z'"
		]
	},
	{
		id: 'pll-jb',
		set: 'pll',
		name: 'Jb perm',
		group: 'Adjacent corners',
		algs: [
			"R U R' F' R U R' U' R' F R2 U' R' U'",
			"R U2 R' U' R U2 L' U R' U' r x",
			"R U2 R' U' R U2 L' U R' U' L",
			"L' U R U' L U2 R' U R U2 R'"
		]
	},
	{
		id: 'pll-ra',
		set: 'pll',
		name: 'Ra perm',
		group: 'Adjacent corners',
		algs: [
			"y2 L U2 L' U2 L F' L' U' L U L F L2",
			"y' R U R' F' R U2 R' U2 R' F R U R U2 R'",
			"y' R U' R' U' R U R D R' U' R D' R' U2 R'",
			"R U2 R' U2 R B' R' U' R U R B R2 U"
		]
	},
	{
		id: 'pll-rb',
		set: 'pll',
		name: 'Rb perm',
		group: 'Adjacent corners',
		algs: [
			"R' U2 R U2 R' F R U R' U' R' F' R2",
			"R' U2 R' D' R U' R' D R U R U' R' U' R",
			"y R2 F R U R U' R' F' R U2 R' U2 R",
			"y' R U2 R' U2 R' F R2 U' R' U' R U R' F' R U R' U R U2 R'"
		]
	},
	{
		id: 'pll-t',
		set: 'pll',
		name: 'T perm',
		group: 'Adjacent corners',
		algs: [
			"R U R' U' R' F R2 U' R' U' R U R' F'",
			"R U R' U' R' F R2 U' R' U F' L' U L",
			"R2 U R2 U' R2 U' D R2 U' R2 U R2 D'",
			"y F2 D R2 U' R2 F2 D' L2 U L2 U'"
		]
	},
	{
		id: 'pll-e',
		set: 'pll',
		name: 'E perm',
		group: 'Opposite corners',
		algs: [
			"y x' R U' R' D R U R' D' R U R' D R U' R' D' x",
			"R2 U R' U' y R U R' U' R U R' U' R U R' y' R U' R2",
			"z U2 R2 F R U R' U' R U R' U' R U R' U' F' R2 U2",
			"y x' R U' R' D R U R' u2 R' U R D R' U' R x"
		]
	},
	{
		id: 'pll-na',
		set: 'pll',
		name: 'Na perm',
		group: 'Opposite corners',
		algs: [
			"R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
			"L U' R U2 L' U R' L U' R U2 L' U R'",
			"z U R' D R2 U' R D' U R' D R2 U' R D' z'",
			"r' D r U2 r' D r U2 r' D r U2 r' D r U2 r' D r"
		]
	},
	{
		id: 'pll-nb',
		set: 'pll',
		name: 'Nb perm',
		group: 'Opposite corners',
		algs: [
			"R' U L' U2 R U' L R' U L' U2 R U' L",
			"R' U R U' R' F' U' F R U R' F R' F' R U' R",
			"z D' R U' R2 D R' U D' R U' R2 D R' U z'",
			"z U' R D' R2 U R' D U' R D' R2 U R' D z'"
		]
	},
	{
		id: 'pll-v',
		set: 'pll',
		name: 'V perm',
		group: 'Opposite corners',
		algs: [
			"R' U R' d' R' F' R2 U' R' U R' F R F",
			"R' U R' U' y R' F' R2 U' R' U R' F R F",
			"z D' R2 D R2 U R' D' R U' R U R' D R U'",
			"R U2 R' D R U' R U' R U R2 D R' U' R D2"
		]
	},
	{
		id: 'pll-y',
		set: 'pll',
		name: 'Y perm',
		group: 'Opposite corners',
		algs: [
			"F R U' R' U' R U R' F' R U R' U' R' F R F'",
			"F R' F R2 U' R' U' R U R' F' R U R' U' F'",
			"R2 U' R2 U' R2 U y' R U R' B2 R U' R'",
			"R2 U' R' U R U' y' x' L' U' R U' R' U' L U"
		]
	}
];
