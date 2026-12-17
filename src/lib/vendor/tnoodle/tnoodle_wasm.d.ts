/* tslint:disable */
/* eslint-disable */

/**
 * `Puzzle.drawScramble(scramble, null).toString()`: the SVG drawing of
 * `scramble` applied to the solved puzzle, default colour scheme,
 * byte-identical to TNoodle. Throws for an invalid scramble.
 */
export function drawScramble(key: string, scramble: string): string;

/**
 * Installs the host hooks. Runs automatically when the module starts; safe
 * to call again.
 */
export function installHooks(): void;

/**
 * Multi-blind: `attempts` strings of `cubes` 333ni scrambles joined by "\n".
 */
export function multiBld(cubes: number, attempts: number): string[];

/**
 * All registry puzzles as `[{key, name}]`, in upstream registry order.
 */
export function puzzles(): Array<any>;

/**
 * One unseeded scramble (fresh entropy, real-clock min2phase search).
 */
export function scramble(key: string): string;

/**
 * `count` unseeded scrambles from one entropy-seeded RNG.
 */
export function scrambles(key: string, count: number): string[];

/**
 * Seeded multi-blind (one SHA1PRNG seeded with `seed`).
 */
export function seededMultiBld(
	seed: string,
	cubes: number,
	attempts: number,
	deterministic: boolean
): string[];

/**
 * Puzzle.generateSeededScramble(seed). `deterministic` selects the virtual
 * clock / fixed solver RNG (bit-exact with the fixtures, see PROGRESS.md A8).
 */
export function seededScramble(key: string, seed: string, deterministic: boolean): string;

/**
 * Puzzle.generateSeededScrambles(seed, count).
 */
export function seededScrambles(
	key: string,
	seed: string,
	count: number,
	deterministic: boolean
): string[];

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
	readonly memory: WebAssembly.Memory;
	readonly drawScramble: (
		a: number,
		b: number,
		c: number,
		d: number
	) => [number, number, number, number];
	readonly installHooks: () => void;
	readonly multiBld: (a: number, b: number) => [number, number, number, number];
	readonly puzzles: () => [number, number, number];
	readonly scramble: (a: number, b: number) => [number, number, number, number];
	readonly scrambles: (a: number, b: number, c: number) => [number, number, number, number];
	readonly seededMultiBld: (
		a: number,
		b: number,
		c: number,
		d: number,
		e: number
	) => [number, number, number, number];
	readonly seededScramble: (
		a: number,
		b: number,
		c: number,
		d: number,
		e: number
	) => [number, number, number, number];
	readonly seededScrambles: (
		a: number,
		b: number,
		c: number,
		d: number,
		e: number,
		f: number
	) => [number, number, number, number];
	readonly __wbindgen_malloc: (a: number, b: number) => number;
	readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
	readonly __wbindgen_free: (a: number, b: number, c: number) => void;
	readonly __wbindgen_exn_store: (a: number) => void;
	readonly __externref_table_alloc: () => number;
	readonly __wbindgen_externrefs: WebAssembly.Table;
	readonly __externref_table_dealloc: (a: number) => void;
	readonly __externref_drop_slice: (a: number, b: number) => void;
	readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init(
	module_or_path?:
		{ module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>
): Promise<InitOutput>;
