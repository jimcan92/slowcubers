import type { AlgCase } from '../sets.ts';

/**
 * The front-right slot, from @moishy/algsets (MIT).
 * The first algorithm of a case defines its picture; the tests prove the others solve the same one.
 */
export const F2L_CASES: AlgCase[] = [
	{
		id: 'f2l-1',
		set: 'f2l',
		name: 'F2L 1',
		group: 'Free pairs',
		algs: ["U R U' R'", "R' F R F'", "y' r' U' R U M'", "y U F' L F L2 U L"]
	},
	{
		id: 'f2l-2',
		set: 'f2l',
		name: 'F2L 2',
		group: 'Free pairs',
		algs: ["F R' F' R", "y' U' R' U R", "U' F' U F", "y U' L' U L"]
	},
	{
		id: 'f2l-3',
		set: 'f2l',
		name: 'F2L 3',
		group: 'Free pairs',
		algs: ["F' U' F", "y' R' U' R", "y L' U' L", "S U R U' R' S'"]
	},
	{
		id: 'f2l-4',
		set: 'f2l',
		name: 'F2L 4',
		group: 'Free pairs',
		algs: ["R U R'", "y' f R f'", "y F U F'", "y2 L U L'"]
	},
	{
		id: 'f2l-5',
		set: 'f2l',
		name: 'F2L 5',
		group: 'Disconnected pairs',
		algs: [
			"U' R U R' U2 R U' R'",
			"F2 L' U' L U F2",
			"U' R U R' U' R U2 R'",
			"U' R U R' U R' F R F'"
		]
	},
	{
		id: 'f2l-6',
		set: 'f2l',
		name: 'F2L 6',
		group: 'Disconnected pairs',
		algs: [
			"U' r U' R' U R U r'",
			"y' U R' U' R U2 R' U R",
			"U F' U' F U2 F' U F",
			"d R' U' R U2 R' U R"
		]
	},
	{
		id: 'f2l-7',
		set: 'f2l',
		name: 'F2L 7',
		group: 'Disconnected pairs',
		algs: [
			"U' R U2 R' U' R U2 R'",
			"M' U' M U2 r U' r'",
			"U' R U2 R' U2 R U' R'",
			"U' R U2 R' U R' F R F'"
		]
	},
	{
		id: 'f2l-8',
		set: 'f2l',
		name: 'F2L 8',
		group: 'Disconnected pairs',
		algs: [
			"r' U2 R2 U R2 U r",
			"y' U R' U2 R U2 R' U R",
			"y U L' U2 L U2 L' U L",
			"d R' U2 R U R' U2 R"
		]
	},
	{
		id: 'f2l-9',
		set: 'f2l',
		name: 'F2L 9',
		group: 'Disconnected pairs',
		algs: [
			"U' R U' R' U F' U' F",
			"F R U R' U' F' R U' R'",
			"U' R U' R' d R' U' R",
			"d R' U' R U' R' U' R"
		]
	},
	{
		id: 'f2l-10',
		set: 'f2l',
		name: 'F2L 10',
		group: 'Disconnected pairs',
		algs: [
			"U' R U R' U R U R'",
			"U2 R U' R' U' R U R'",
			"d R' U R d' R U R'",
			"y' U R' U R U' f R f'"
		]
	},
	{
		id: 'f2l-11',
		set: 'f2l',
		name: 'F2L 11',
		group: 'Connected pairs',
		algs: [
			"U' R U2 R' U F' U' F",
			"y' R U2 R2 U' R2 U' R'",
			"F' U L' U2 L U2 F",
			"U' R U2 R' d R' U' R"
		]
	},
	{
		id: 'f2l-12',
		set: 'f2l',
		name: 'F2L 12',
		group: 'Connected pairs',
		algs: [
			"R U' R' U R U' R' U2 R U' R'",
			"R' U2 R2 U R2 U R",
			"U F' U2 F U' R U R'",
			"U R U' R' U' R U R' U' R U R'"
		]
	},
	{
		id: 'f2l-13',
		set: 'f2l',
		name: 'F2L 13',
		group: 'Connected pairs',
		algs: [
			"y' U R' U R U' R' U' R",
			"M' U' R U R' U2 R U' r'",
			"R U' R' U R' F R F' R U' R'",
			"d R' U R U' R' U' R"
		]
	},
	{
		id: 'f2l-14',
		set: 'f2l',
		name: 'F2L 14',
		group: 'Connected pairs',
		algs: [
			"U' R U' R' U R U R'",
			"R U2 R' U2 R U R' U2 R U' R'",
			"U' R2 D R' U R D' R2",
			"U2 R2 U R' U R U2 R2"
		]
	},
	{
		id: 'f2l-15',
		set: 'f2l',
		name: 'F2L 15',
		group: 'Connected pairs',
		algs: [
			"M U r U' r' U' M'",
			"R' D' R U' R' D R U R U' R'",
			"R U R' U2 R U' R' U R U' R'",
			"F' U F U2 R U R'"
		]
	},
	{
		id: 'f2l-16',
		set: 'f2l',
		name: 'F2L 16',
		group: 'Connected pairs',
		algs: [
			"R U' R' U2 F' U' F",
			"R U' R' U2 y' R' U' R",
			"U M' U R U' r' U' R U R'",
			"U F U R U' R' F' R U R'"
		]
	},
	{
		id: 'f2l-17',
		set: 'f2l',
		name: 'F2L 17',
		group: 'Connected pairs',
		algs: [
			"R U2 R' U' R U R'",
			"y2 L U2 L' U' L U L'",
			"R U R' U' R U2 R' U2 R U R'",
			"y L F' L' F L' U L U' L' U L"
		]
	},
	{
		id: 'f2l-18',
		set: 'f2l',
		name: 'F2L 18',
		group: 'Connected pairs',
		algs: [
			"y' R' U2 R U R' U' R",
			"y L' U2 L U L' U' L",
			"F' U2 F U F' U' F",
			"R' F R F' R U' R' U R U' R'"
		]
	},
	{
		id: 'f2l-19',
		set: 'f2l',
		name: 'F2L 19',
		group: 'Disconnected pairs',
		algs: [
			"U R U2 R' U R U' R'",
			"U R U2 R2 F R F'",
			"R U' R' U R U' R' U R U R'",
			"d f R2 f' U f R' f'"
		]
	},
	{
		id: 'f2l-20',
		set: 'f2l',
		name: 'F2L 20',
		group: 'Disconnected pairs',
		algs: [
			"y' U' R' U2 R U' R' U R",
			"U' R U' R2 F R F' R U' R'",
			"y U' L' U2 L U' L' U L",
			"U' F' U2 F U' F' U F"
		]
	},
	{
		id: 'f2l-21',
		set: 'f2l',
		name: 'F2L 21',
		group: 'Disconnected pairs',
		algs: ["U2 R U R' U R U' R'", "R U' R' U2 R U R'", "R B U2 B' R'", "y' f R' f' U2 f R f'"]
	},
	{
		id: 'f2l-22',
		set: 'f2l',
		name: 'F2L 22',
		group: 'Disconnected pairs',
		algs: ["r U' r' U2 r U r'", "F' L' U2 L F", "y' U2 R' U' R U' R' U R", "y U2 L' U' L U' L' U L"]
	},
	{
		id: 'f2l-23',
		set: 'f2l',
		name: 'F2L 23',
		group: 'Connected pairs',
		algs: [
			"U R U' R' U' R U' R' U R U' R'",
			"R U R' U2 R U R' U' R U R'",
			"U2 R2 U2 R' U' R U' R2",
			"R U' R2 D' R U2 R' D R"
		]
	},
	{
		id: 'f2l-24',
		set: 'f2l',
		name: 'F2L 24',
		group: 'Connected pairs',
		algs: [
			"F U R U' R' F' R U' R'",
			"U' R U R2 F R F' R U' R'",
			"y' R' U' R U2 R' U' R U R' U' R",
			"y U' L' U L U L' U L U' L' U L"
		]
	},
	{
		id: 'f2l-25',
		set: 'f2l',
		name: 'F2L 25',
		group: 'Corner in slot',
		algs: [
			"U' R' F R F' R U R'",
			"R' F' R U R U' R' F",
			"U' F' R U R' U' R' F R",
			"U' F' U F U R U' R'"
		]
	},
	{
		id: 'f2l-26',
		set: 'f2l',
		name: 'F2L 26',
		group: 'Corner in slot',
		algs: [
			"U R U' R' F R' F' R",
			"R S' R' U R S R'",
			"U R U R' U' y L' U' L",
			"U R U' R' U' F' U F"
		]
	},
	{
		id: 'f2l-27',
		set: 'f2l',
		name: 'F2L 27',
		group: 'Corner in slot',
		algs: [
			"R U' R' U R U' R'",
			"F' U' F U2 R U' R'",
			"y' f R' f' U f R' f'",
			"y' f R' f' r' U' R U M'"
		]
	},
	{
		id: 'f2l-28',
		set: 'f2l',
		name: 'F2L 28',
		group: 'Corner in slot',
		algs: ["R U R' U' F R' F' R", "y L' U L U' L' U L", "F' U F U' F' U F", "y' R' U R U' R' U R"]
	},
	{
		id: 'f2l-29',
		set: 'f2l',
		name: 'F2L 29',
		group: 'Corner in slot',
		algs: [
			"R' F R F' U R U' R'",
			"y L' U' L U L' U' L",
			"y' R' U' R U R' U' R",
			"R' F R F' R' F R F'"
		]
	},
	{
		id: 'f2l-30',
		set: 'f2l',
		name: 'F2L 30',
		group: 'Corner in slot',
		algs: ["R U R' U' R U R'", "U' R U2 R' U2 R U R'", "U' F R' F' R2 U R'", "U2 F' U F R U R'"]
	},
	{
		id: 'f2l-31',
		set: 'f2l',
		name: 'F2L 31',
		group: 'Edge in slot',
		algs: ["U' R' F R F' R U' R'", "R U' R' U y' R' U R", "F' U F R U2 R'", "R U' R' U y L' U L"]
	},
	{
		id: 'f2l-32',
		set: 'f2l',
		name: 'F2L 32',
		group: 'Edge in slot',
		algs: [
			"U R U' R' U R U' R' U R U' R'",
			"R U R' U' R U R' U' R U R'",
			'R2 U R2 U R2 U2 R2',
			"U' F R' F' R U' R U R'"
		]
	},
	{
		id: 'f2l-33',
		set: 'f2l',
		name: 'F2L 33',
		group: 'Edge in slot',
		algs: [
			"U' R U' R' U2 R U' R'",
			"y R' D R U' R' D' R",
			"R U R' U' R U' R' U R U' R'",
			"U' R U' R' U' R U2 R'"
		]
	},
	{
		id: 'f2l-34',
		set: 'f2l',
		name: 'F2L 34',
		group: 'Edge in slot',
		algs: [
			"U R U R' U2 R U R'",
			"U' R U2 R' U R U R'",
			"U R' D' R U' R' D R",
			"y U L' U L U2 L' U L"
		]
	},
	{
		id: 'f2l-35',
		set: 'f2l',
		name: 'F2L 35',
		group: 'Edge in slot',
		algs: [
			"U' R U R' U F' U' F",
			"U2 R U R' F R' F' R",
			"U' R U R' U y' R' U' R",
			"U' R U R' d R' U' R"
		]
	},
	{
		id: 'f2l-36',
		set: 'f2l',
		name: 'F2L 36',
		group: 'Edge in slot',
		algs: [
			"U F' U' F U' R U R'",
			"U2 R' F R F' U2 R U R'",
			"R2 u R U R' U' u' R' U R'",
			"R2 D r' U r D' R' U R'"
		]
	},
	{
		id: 'f2l-37',
		set: 'f2l',
		name: 'F2L 37',
		group: 'Pieces in slot',
		algs: [
			"R2 U2 F R2 F' U2 R' U R'",
			"R' F R F' R U' R' U R U' R' U2 R U' R'",
			"R U2 R' U R U2 R' U F' U' F",
			"R U R' U2 R U2 R' U y' R' U' R"
		]
	},
	{
		id: 'f2l-38',
		set: 'f2l',
		name: 'F2L 38',
		group: 'Pieces in slot',
		algs: [
			"R U' R' U' R U R' U2 R U' R'",
			"R U R' U' R U2 R' U' R U R'",
			"R2 U2 R' U' R U' R' U2 R'",
			"R U' R' U' R U R' U' R U2 R'"
		]
	},
	{
		id: 'f2l-39',
		set: 'f2l',
		name: 'F2L 39',
		group: 'Pieces in slot',
		algs: [
			"R U' R' U R U2 R' U R U' R'",
			"R U2 R U R' U R U2 R2",
			"R U R' U2 R U' R' U R U R'",
			"R U2 R' U R U' R' U R U R'"
		]
	},
	{
		id: 'f2l-40',
		set: 'f2l',
		name: 'F2L 40',
		group: 'Pieces in slot',
		algs: [
			"r U' r' U2 r U r' R U R'",
			"F' L' U2 L F R U R'",
			"R U' R' F R U R' U' F' R U' R'",
			"R U' R' U' R U' R' U y' R' U' R"
		]
	},
	{
		id: 'f2l-41',
		set: 'f2l',
		name: 'F2L 41',
		group: 'Pieces in slot',
		algs: [
			"R U' R' r U' r' U2 r U r'",
			"R U' R' F' L' U2 L F",
			"R U R' U' y M U' R' F R U M'",
			"R U R' U' R U' R' U2 y' R' U' R"
		]
	}
];
