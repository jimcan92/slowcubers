import type { AlgCase } from '../sets.ts';

/**
 * The algorithms come from Twisty Timer (GPL-3.0), the shape groups from @moishy/algsets (MIT).
 * The first algorithm of a case defines its picture; the tests prove the others solve the same one.
 */
export const OLL_CASES: AlgCase[] = [
	{
		id: 'oll-1',
		set: 'oll',
		name: 'OLL 1',
		group: 'Dot',
		algs: [
			"R U2 R2 F R F' U2 R' F R F'",
			"R U B' R B R2 U' R' F R F'",
			"y R U' R2 D' r U' r' D R2 U R'",
			"r U R' U R' r2 U' R' U R' r2 U2 r'"
		]
	},
	{
		id: 'oll-2',
		set: 'oll',
		name: 'OLL 2',
		group: 'Dot',
		algs: [
			"F R U R' U' F' f R U R' U' f'",
			"F R U R' U' S R U R' U' f'",
			"y r U r' U2 R U2 R' U2 r U' r'",
			"F R U r' U' R U R' M' U' F'"
		]
	},
	{
		id: 'oll-3',
		set: 'oll',
		name: 'OLL 3',
		group: 'Dot',
		algs: [
			"y' f R U R' U' f' U' F R U R' U' F'",
			"r' R2 U R' U r U2 r' U M'",
			"r' R U R' F2 R U L' U L M'",
			"y F U R U' R' F' U F R U R' U' F'"
		]
	},
	{
		id: 'oll-4',
		set: 'oll',
		name: 'OLL 4',
		group: 'Dot',
		algs: [
			"y' f R U R' U' f' U F R U R' U' F'",
			"M U' r U2 r' U' R U' R2 r",
			"y F U R U' R' F' U' F R U R' U' F'",
			"y2 r R2 U' R U' r' U2 r U' M"
		]
	},
	{
		id: 'oll-5',
		set: 'oll',
		name: 'OLL 5',
		group: 'Square',
		algs: [
			"r' U2 R U R' U r",
			"y2 l' U2 L U L' U l",
			"y2 R' F2 r U r' F R",
			"L' U' L2 F' L' F2 U' F'"
		]
	},
	{
		id: 'oll-6',
		set: 'oll',
		name: 'OLL 6',
		group: 'Square',
		algs: [
			"r U2 R' U' R U' r'",
			"y2 l U2 L' U' L U' l'",
			'y2 R U R2 F R F2 U F',
			"y' x' D R2 U' R' U R' D' x"
		]
	},
	{
		id: 'oll-7',
		set: 'oll',
		name: 'OLL 7',
		group: 'Lightning',
		algs: [
			"r U R' U R U2 r'",
			"L' U2 L U2 L F' L' F",
			"F R' F' R U2 R U2 R'",
			"r U r' U R U' R' r U' r'"
		]
	},
	{
		id: 'oll-8',
		set: 'oll',
		name: 'OLL 8',
		group: 'Lightning',
		algs: [
			"y2 r' U' R U' R' U2 r",
			"l' U' L U' L' U2 l",
			"R U2 R' U2 R' F R F'",
			"F' L F L' U2 L' U2 L"
		]
	},
	{
		id: 'oll-9',
		set: 'oll',
		name: 'OLL 9',
		group: 'Fish',
		algs: [
			"y R U R' U' R' F R2 U R' U' F'",
			"y2 R' U' R U' R' U R' F R F' U R",
			"r' R2 U2 R' U' R U' R' U' M'",
			"y' L' U' L U' L F' L' F L' U2 L"
		]
	},
	{
		id: 'oll-10',
		set: 'oll',
		name: 'OLL 10',
		group: 'Fish',
		algs: [
			"R U R' U R' F R F' R U2 R'",
			"R U R' y R' F R U' R' F' R",
			"y2 L' U' L U L F' L2 U' L U F",
			"R U R' y' r' U r U' r' U' r"
		]
	},
	{
		id: 'oll-11',
		set: 'oll',
		name: 'OLL 11',
		group: 'Lightning',
		algs: ["r' R2 U R' U R U2 R' U M'", "M R U R' U R U2 R' U M'", "y2 r U R' U R' F R F' R U2 r'"]
	},
	{
		id: 'oll-12',
		set: 'oll',
		name: 'OLL 12',
		group: 'Lightning',
		algs: [
			"F R U R' U' F' U F R U R' U' F'",
			"y' r R2 U' R U' R' U2 R U' R r'",
			"y M U2 R' U' R U' R' U2 R U M'",
			"y M L' U' L U' L' U2 L U' M'"
		]
	},
	{
		id: 'oll-13',
		set: 'oll',
		name: 'OLL 13',
		group: 'Knight',
		algs: [
			"r U' r' U' r U r' F' U F",
			"F U R U' R2 F' R U R U' R'",
			"F U R U2 R' U' R U R' F'",
			"r U' r' U' r U r' y' R' U R"
		]
	},
	{
		id: 'oll-14',
		set: 'oll',
		name: 'OLL 14',
		group: 'Knight',
		algs: [
			"R' F R U R' F' R F U' F'",
			"R' F R U R' F' R y' R U' R'",
			"F' U' r' F r2 U r' U' r' F r",
			"y2 r' U r U r' U' r y R U' R'"
		]
	},
	{
		id: 'oll-15',
		set: 'oll',
		name: 'OLL 15',
		group: 'Knight',
		algs: [
			"r' U' r R' U' R U r' U r",
			"y2 l' U' l L' U' L U l' U l",
			"r' U' M' U' R U r' U r",
			"y' R' U2 R U R' F U R U' R' F' R"
		]
	},
	{
		id: 'oll-16',
		set: 'oll',
		name: 'OLL 16',
		group: 'Knight',
		algs: [
			"r U r' R U R' U' r U' r'",
			"r U M U R' U' r U' r'",
			"y2 R' F R U R' U' F' R U' R' U2 R",
			"y2 l U l' L U L' U' l U' l'"
		]
	},
	{
		id: 'oll-17',
		set: 'oll',
		name: 'OLL 17',
		group: 'Dot',
		algs: [
			"R U R' U R' F R F' U2 R' F R F'",
			"f R U R' U' f' U' R U R' U' R' F R F'",
			"y2 F R' F' R2 r' U R U' R' U' M'",
			"y' F' r U r' U' S r' F r S'"
		]
	},
	{
		id: 'oll-18',
		set: 'oll',
		name: 'OLL 18',
		group: 'Dot',
		algs: [
			"r U R' U R U2 r2 U' R U' R' U2 r",
			"y R U2 R2 F R F' U2 M' U R U' r'",
			"y2 F R U R' d R' U2 R' F R F'",
			"y2 F R U R' U y' R' U2 R' F R F'"
		]
	},
	{
		id: 'oll-19',
		set: 'oll',
		name: 'OLL 19',
		group: 'Dot',
		algs: [
			"M U R U R' U' M' R' F R F'",
			"r' R U R U R' U' r R2 F R F'",
			"r' U2 R U R' U r2 U2 R' U' R U' r'",
			"R' U2 F R U R' U' F2 U2 F R"
		]
	},
	{
		id: 'oll-20',
		set: 'oll',
		name: 'OLL 20',
		group: 'Dot',
		algs: [
			"M U R U R' U' M2 U R U' r'",
			"r U R' U' M2 U R U' R' U' M'",
			"M' U M' U M' U M' U' M' U M' U M' U M'",
			"M' U' R' U' R U M2 U' R' U r"
		]
	},
	{
		id: 'oll-21',
		set: 'oll',
		name: 'OLL 21',
		group: 'Cross',
		algs: [
			"y R U2 R' U' R U R' U' R U' R'",
			"y F R U R' U' R U R' U' R U R' U' F'",
			"R U R' U R U' R' U R U2 R'",
			"R' U' R U' R' U R U' R' U2 R"
		]
	},
	{
		id: 'oll-22',
		set: 'oll',
		name: 'OLL 22',
		group: 'Cross',
		algs: ["R U2 R2 U' R2 U' R2 U2 R", "f R U R' U' f' F R U R' U' F'", "R' U2 R2 U R2 U R2 U2 R'"]
	},
	{
		id: 'oll-23',
		set: 'oll',
		name: 'OLL 23',
		group: 'Cross',
		algs: [
			"R2 D R' U2 R D' R' U2 R'",
			"y2 R2 D' R U2 R' D R U2 R",
			"y R U R' U' R U' R' U2 R U' R' U2 R U R'",
			"R U R' U R U2 R2 U' R U' R' U2 R"
		]
	},
	{
		id: 'oll-24',
		set: 'oll',
		name: 'OLL 24',
		group: 'Cross',
		algs: [
			"r U R' U' r' F R F'",
			"y2 l' U' L U R U' r' F",
			"y' x' R U R' D R U' R' D' x",
			"r U R' U' L' U R U' x'"
		]
	},
	{
		id: 'oll-25',
		set: 'oll',
		name: 'OLL 25',
		group: 'Cross',
		algs: [
			"y F' r U R' U' r' F R",
			"R' F R B' R' F' R B",
			"F R' F' r U R U' r'",
			"y2 R U2 R' U' R U R' U' R U R' U' R U' R'"
		]
	},
	{
		id: 'oll-26',
		set: 'oll',
		name: 'OLL 26',
		group: 'Cross',
		algs: [
			"y R U2 R' U' R U' R'",
			"R' U' R U' R' U2 R",
			"y2 L' U' L U' L' U2 L",
			"R' U L U' R U L'"
		]
	},
	{
		id: 'oll-27',
		set: 'oll',
		name: 'OLL 27',
		group: 'Cross',
		algs: ["R U R' U R U2 R'", "y' R' U2 R U R' U R", "R U' L' U R' U' L", "y L' U2 L U L' U L"]
	},
	{
		id: 'oll-28',
		set: 'oll',
		name: 'OLL 28',
		group: 'Corners oriented',
		algs: [
			"r U R' U' M U R U' R'",
			"y2 M' U M U2 M' U M",
			"M U M' U2 M U M'",
			"y' M' U' M U2 M' U' M"
		]
	},
	{
		id: 'oll-29',
		set: 'oll',
		name: 'OLL 29',
		group: 'Awkward',
		algs: [
			"M U R U R' U' R' F R F' M'",
			"r2 D' r U r' D r2 U' r' U' r",
			"y R U R' U' R U' R' F' U' F R U R'",
			"y2 R' F R F' R U2 R' U' F' U' F"
		]
	},
	{
		id: 'oll-30',
		set: 'oll',
		name: 'OLL 30',
		group: 'Awkward',
		algs: [
			"M U' L' U' L U L F' L' F M'",
			"y' r' D' r U' r' D r2 U' r' U r U r'",
			"y2 F R' F R2 U' R' U' R U R' F2",
			"R2 U R' B' R U' R2 U R B R'"
		]
	},
	{
		id: 'oll-31',
		set: 'oll',
		name: 'OLL 31',
		group: 'P shape',
		algs: [
			"R' U' F U R U' R' F' R",
			"y2 S' L' U' L U L F' L' f",
			"y' F R' F' R U R U R' U' R U' R'",
			"y S R U R' U' f' U' F"
		]
	},
	{
		id: 'oll-32',
		set: 'oll',
		name: 'OLL 32',
		group: 'P shape',
		algs: [
			"S R U R' U' R' F R f'",
			"R U B' U' R' U R B R'",
			"y2 L U F' U' L' U L F L'",
			"R d L' d' R' U l U l'"
		]
	},
	{
		id: 'oll-33',
		set: 'oll',
		name: 'OLL 33',
		group: 'T shape',
		algs: [
			"R U R' U' R' F R F'",
			"F R U' R' U R U R' F'",
			"y2 L' U' L U L F' L' F",
			"y' r' U' r' D' r U r' D r2"
		]
	},
	{
		id: 'oll-34',
		set: 'oll',
		name: 'OLL 34',
		group: 'C shape',
		algs: [
			"y2 R U R' U' B' R' F R F' B",
			"y2 R U R2 U' R' F R U R U' F'",
			"F R U R' U' R' F' r U R U' r'",
			"y2 R U R' U' y' r' U' R U M'"
		]
	},
	{
		id: 'oll-35',
		set: 'oll',
		name: 'OLL 35',
		group: 'Fish',
		algs: [
			"R U2 R2 F R F' R U2 R'",
			"f R U R' U' f' R U R' U R U2 R'",
			"y' R U2 R' U' R U' R' U2 F R U R' U' F'",
			"R U2 R' U' y' r' U r U' r' U' r"
		]
	},
	{
		id: 'oll-36',
		set: 'oll',
		name: 'OLL 36',
		group: 'W shape',
		algs: [
			"y2 L' U' L U' L' U L U L F' L' F",
			"R' U' R U' R' U R U l U' R' U x",
			"R' U' R U' R' U R U R y R' F' R",
			"R U2 r D r' U2 r D' R' r'"
		]
	},
	{
		id: 'oll-37',
		set: 'oll',
		name: 'OLL 37',
		group: 'Fish',
		algs: [
			"F R U' R' U' R U R' F'",
			"F R' F' R U R U' R'",
			"R' F R F' U' F' U F",
			"y' R U2 R' F R' F' R2 U2 R'"
		]
	},
	{
		id: 'oll-38',
		set: 'oll',
		name: 'OLL 38',
		group: 'W shape',
		algs: ["R U R' U R U' R' U' R' F R F'", "L' U' L F L' U' L U L F' L' U L F' L' F"]
	},
	{
		id: 'oll-39',
		set: 'oll',
		name: 'OLL 39',
		group: 'Lightning',
		algs: [
			"y L F' L' U' L U F U' L'",
			"y' R U R' F' U' F U R U2 R'",
			"y' R B' R' U' R U B U' R'",
			"R' r' D' r U' r' D r U R"
		]
	},
	{
		id: 'oll-40',
		set: 'oll',
		name: 'OLL 40',
		group: 'Lightning',
		algs: [
			"y R' F R U R' U' F' U R",
			"R r D r' U r D' r' U' R'",
			"y' f R' F' R U R U' R' S'",
			"y' F R U R' U' F' R U R' U R U2 R'"
		]
	},
	{
		id: 'oll-41',
		set: 'oll',
		name: 'OLL 41',
		group: 'Awkward',
		algs: [
			"y2 R U R' U R U2 R' F R U R' U' F'",
			"R U' R' U2 R U y R U' R' U' F'",
			"y' L F' L' F L F' L' F L' U' L U L' U' L",
			"f R U R' U' f' U' R U R' U R U2 R'"
		]
	},
	{
		id: 'oll-42',
		set: 'oll',
		name: 'OLL 42',
		group: 'Awkward',
		algs: [
			"R' U' R U' R' U2 R F R U R' U' F'",
			"y R' F R F' R' F R F' R U R' U' R U R'",
			"L' U L U2 L' U' y' L' U L U F",
			"y2 R' U R U2 R' U' F' U F U R"
		]
	},
	{
		id: 'oll-43',
		set: 'oll',
		name: 'OLL 43',
		group: 'P shape',
		algs: ["f' L' U' L U f", "y2 F' U' L' U L F", "y R' U' F' U F R", "y2 R' U' F R' F' R U R"]
	},
	{
		id: 'oll-44',
		set: 'oll',
		name: 'OLL 44',
		group: 'P shape',
		algs: [
			"f R U R' U' f'",
			"y2 F U R U' R' F'",
			"y2 r U x' R U' R' U x U' r'",
			"y' L d R U' R' F'"
		]
	},
	{
		id: 'oll-45',
		set: 'oll',
		name: 'OLL 45',
		group: 'T shape',
		algs: ["F R U R' U' F'", "y2 f U R U' R' f'", "y2 F' L' U' L U F", "F R2 D R' U R D' R2 U' F'"]
	},
	{
		id: 'oll-46',
		set: 'oll',
		name: 'OLL 46',
		group: 'C shape',
		algs: ["R' U' R' F R F' U R", "y F R U R' y' R' U R U2 R'", "y2 r' F' L' U L U' F r"]
	},
	{
		id: 'oll-47',
		set: 'oll',
		name: 'OLL 47',
		group: 'L shape',
		algs: [
			"F' L' U' L U L' U' L U F",
			"R' U' R' F R F' R' F R F' U R",
			"R' U' l' U R U' R' U R U' x' U R",
			"y2 B' R' U' R U R' U' R U B"
		]
	},
	{
		id: 'oll-48',
		set: 'oll',
		name: 'OLL 48',
		group: 'L shape',
		algs: ["F R U R' U' R U R' U' F'", "R U2 R' U' R U R' U2 R' F R F'"]
	},
	{
		id: 'oll-49',
		set: 'oll',
		name: 'OLL 49',
		group: 'L shape',
		algs: [
			"y2 r U' r2 U r2 U r2 U' r",
			"l U' l2 U l2 U l2 U' l",
			"R B' R2 F R2 B R2 F' R",
			"y2 R' F R' F' R2 U2 B' R B R'"
		]
	},
	{
		id: 'oll-50',
		set: 'oll',
		name: 'OLL 50',
		group: 'L shape',
		algs: [
			"r' U r2 U' r2 U' r2 U r'",
			"y2 R' F R2 B' R2 F' R2 B R'",
			"y' R U2 R' U' R U' R' F R U R' U' F'",
			"y2 l' U l2 U' l2 U' l2 U l'"
		]
	},
	{
		id: 'oll-51',
		set: 'oll',
		name: 'OLL 51',
		group: 'Line',
		algs: [
			"f R U R' U' R U R' U' f'",
			"y2 F U R U' R' U R U' R' F'",
			"y' R' U' R' F R F' R U' R' U2 R",
			"y2 f' L' U' L U L' U' L U f"
		]
	},
	{
		id: 'oll-52',
		set: 'oll',
		name: 'OLL 52',
		group: 'Line',
		algs: [
			"R U R' U R d' R U' R' F'",
			"R' U' R U' R' d R' U R B",
			"R' U' R U' R' U F' U F R",
			"R U R' U R U' y R U' R' F'"
		]
	},
	{
		id: 'oll-53',
		set: 'oll',
		name: 'OLL 53',
		group: 'L shape',
		algs: [
			"r' U' R U' R' U R U' R' U2 r",
			"y2 l' U' L U' L' U L U' L' U2 l",
			"y r' U2 R U R' U' R U R' U r",
			"y' l' U2 L U L' U' L U L' U l"
		]
	},
	{
		id: 'oll-54',
		set: 'oll',
		name: 'OLL 54',
		group: 'L shape',
		algs: [
			"r U R' U R U' R' U R U2 r'",
			"y' r U2 R' U' R U R' U' R U' r'",
			"F' L' U' L U L' U L U' L' U' L F",
			"y2 F R' F' R U2 F2 L F L' F"
		]
	},
	{
		id: 'oll-55',
		set: 'oll',
		name: 'OLL 55',
		group: 'Line',
		algs: [
			"R U2 R2 U' R U' R' U2 F R F'",
			"y R' F R U R U' R2 F' R2 U' R' U R U R'",
			"r U2 R2 F R F' U2 r' F R F'",
			"R' U2 R2 U R' U R U2 y R' F' R"
		]
	},
	{
		id: 'oll-56',
		set: 'oll',
		name: 'OLL 56',
		group: 'Line',
		algs: [
			"r U r' U R U' R' U R U' R' r U' r'",
			"F R U R' U' R F' r U R' U' r'",
			"y f R U R' U' f' F R U R' U' R U R' U' F'",
			"r' U' r U' R' U R U' R' U R r' U r"
		]
	},
	{
		id: 'oll-57',
		set: 'oll',
		name: 'OLL 57',
		group: 'Corners oriented',
		algs: [
			"R U R' U' M' U R U' r'",
			"M' U M' U M' U2 M U M U M",
			"R U R' U' r R' U R U' r'",
			"M' U M' U M' U M' U2 M' U M' U M' U M'"
		]
	}
];
