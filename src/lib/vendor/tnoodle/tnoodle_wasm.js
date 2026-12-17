/* eslint-disable */
// @ts-nocheck
/* @ts-self-types="./tnoodle_wasm.d.ts" */

/**
 * `Puzzle.drawScramble(scramble, null).toString()`: the SVG drawing of
 * `scramble` applied to the solved puzzle, default colour scheme,
 * byte-identical to TNoodle. Throws for an invalid scramble.
 * @param {string} key
 * @param {string} scramble
 * @returns {string}
 */
export function drawScramble(key, scramble) {
	let deferred4_0;
	let deferred4_1;
	try {
		let ptr0, len0, ptr1, len1;
		try {
			ptr0 = passStringToWasm0(key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			len0 = WASM_VECTOR_LEN;
			ptr1 = passStringToWasm0(scramble, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			len1 = WASM_VECTOR_LEN;
		} catch (e) {
			if (ptr1) {
				wasm.__wbindgen_free(ptr1, len1 * 1, 1);
			}
			if (ptr0) {
				wasm.__wbindgen_free(ptr0, len0 * 1, 1);
			}
			throw e;
		}
		const ret = wasm.drawScramble(ptr0, len0, ptr1, len1);
		var ptr3 = ret[0];
		var len3 = ret[1];
		if (ret[3]) {
			ptr3 = 0;
			len3 = 0;
			throw takeFromExternrefTable0(ret[2]);
		}
		deferred4_0 = ptr3;
		deferred4_1 = len3;
		return getStringFromWasm0(ptr3, len3);
	} finally {
		wasm.__wbindgen_free(deferred4_0, deferred4_1, 1);
	}
}

/**
 * Installs the host hooks. Runs automatically when the module starts; safe
 * to call again.
 */
export function installHooks() {
	wasm.installHooks();
}

/**
 * Multi-blind: `attempts` strings of `cubes` 333ni scrambles joined by "\n".
 * @param {number} cubes
 * @param {number} attempts
 * @returns {string[]}
 */
export function multiBld(cubes, attempts) {
	const ret = wasm.multiBld(cubes, attempts);
	if (ret[3]) {
		throw takeFromExternrefTable0(ret[2]);
	}
	var v1 = getArrayJsValueFromWasm0(ret[0], ret[1]);
	wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
	return v1;
}

/**
 * All registry puzzles as `[{key, name}]`, in upstream registry order.
 * @returns {Array<any>}
 */
export function puzzles() {
	const ret = wasm.puzzles();
	if (ret[2]) {
		throw takeFromExternrefTable0(ret[1]);
	}
	return takeFromExternrefTable0(ret[0]);
}

/**
 * One unseeded scramble (fresh entropy, real-clock min2phase search).
 * @param {string} key
 * @returns {string}
 */
export function scramble(key) {
	let deferred3_0;
	let deferred3_1;
	try {
		const ptr0 = passStringToWasm0(key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
		const len0 = WASM_VECTOR_LEN;
		const ret = wasm.scramble(ptr0, len0);
		var ptr2 = ret[0];
		var len2 = ret[1];
		if (ret[3]) {
			ptr2 = 0;
			len2 = 0;
			throw takeFromExternrefTable0(ret[2]);
		}
		deferred3_0 = ptr2;
		deferred3_1 = len2;
		return getStringFromWasm0(ptr2, len2);
	} finally {
		wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
	}
}

/**
 * `count` unseeded scrambles from one entropy-seeded RNG.
 * @param {string} key
 * @param {number} count
 * @returns {string[]}
 */
export function scrambles(key, count) {
	const val2 = +count;
	const ptr0 = passStringToWasm0(key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
	const len0 = WASM_VECTOR_LEN;
	const ret = wasm.scrambles(ptr0, len0, val2);
	if (ret[3]) {
		throw takeFromExternrefTable0(ret[2]);
	}
	var v3 = getArrayJsValueFromWasm0(ret[0], ret[1]);
	wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
	return v3;
}

/**
 * Seeded multi-blind (one SHA1PRNG seeded with `seed`).
 * @param {string} seed
 * @param {number} cubes
 * @param {number} attempts
 * @param {boolean} deterministic
 * @returns {string[]}
 */
export function seededMultiBld(seed, cubes, attempts, deterministic) {
	const val2 = +cubes;
	const val3 = +attempts;
	const val4 = +deterministic;
	const ptr0 = passStringToWasm0(seed, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
	const len0 = WASM_VECTOR_LEN;
	const ret = wasm.seededMultiBld(ptr0, len0, val2, val3, val4);
	if (ret[3]) {
		throw takeFromExternrefTable0(ret[2]);
	}
	var v5 = getArrayJsValueFromWasm0(ret[0], ret[1]);
	wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
	return v5;
}

/**
 * Puzzle.generateSeededScramble(seed). `deterministic` selects the virtual
 * clock / fixed solver RNG (bit-exact with the fixtures, see PROGRESS.md A8).
 * @param {string} key
 * @param {string} seed
 * @param {boolean} deterministic
 * @returns {string}
 */
export function seededScramble(key, seed, deterministic) {
	let deferred5_0;
	let deferred5_1;
	try {
		const val3 = +deterministic;
		let ptr0, len0, ptr1, len1;
		try {
			ptr0 = passStringToWasm0(key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			len0 = WASM_VECTOR_LEN;
			ptr1 = passStringToWasm0(seed, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			len1 = WASM_VECTOR_LEN;
		} catch (e) {
			if (ptr1) {
				wasm.__wbindgen_free(ptr1, len1 * 1, 1);
			}
			if (ptr0) {
				wasm.__wbindgen_free(ptr0, len0 * 1, 1);
			}
			throw e;
		}
		const ret = wasm.seededScramble(ptr0, len0, ptr1, len1, val3);
		var ptr4 = ret[0];
		var len4 = ret[1];
		if (ret[3]) {
			ptr4 = 0;
			len4 = 0;
			throw takeFromExternrefTable0(ret[2]);
		}
		deferred5_0 = ptr4;
		deferred5_1 = len4;
		return getStringFromWasm0(ptr4, len4);
	} finally {
		wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
	}
}

/**
 * Puzzle.generateSeededScrambles(seed, count).
 * @param {string} key
 * @param {string} seed
 * @param {number} count
 * @param {boolean} deterministic
 * @returns {string[]}
 */
export function seededScrambles(key, seed, count, deterministic) {
	const val3 = +count;
	const val4 = +deterministic;
	let ptr0, len0, ptr1, len1;
	try {
		ptr0 = passStringToWasm0(key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
		len0 = WASM_VECTOR_LEN;
		ptr1 = passStringToWasm0(seed, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
		len1 = WASM_VECTOR_LEN;
	} catch (e) {
		if (ptr1) {
			wasm.__wbindgen_free(ptr1, len1 * 1, 1);
		}
		if (ptr0) {
			wasm.__wbindgen_free(ptr0, len0 * 1, 1);
		}
		throw e;
	}
	const ret = wasm.seededScrambles(ptr0, len0, ptr1, len1, val3, val4);
	if (ret[3]) {
		throw takeFromExternrefTable0(ret[2]);
	}
	var v5 = getArrayJsValueFromWasm0(ret[0], ret[1]);
	wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
	return v5;
}
function __wbg_get_imports() {
	const import0 = {
		__proto__: null,
		__wbg_Error_208446807d0d1e30: function (arg0, arg1) {
			const ret = Error(getStringFromWasm0(arg0, arg1));
			return ret;
		},
		__wbg___wbindgen_debug_string_f249a2a76caa9a55: function (arg0, arg1) {
			const ret = debugString(arg1);
			const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			const len1 = WASM_VECTOR_LEN;
			getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
			getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
		},
		__wbg___wbindgen_string_get_7ce8eee7fd327545: function (arg0, arg1) {
			const obj = arg1;
			const ret = typeof obj === 'string' ? obj : undefined;
			var ptr1 = isLikeNone(ret)
				? 0
				: passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			var len1 = WASM_VECTOR_LEN;
			getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 1, len1, true);
			getDataViewMemory0().setInt32((arg0 >>> 0) + 4 * 0, ptr1, true);
		},
		__wbg___wbindgen_throw_4c88d8bf264fd984: function (arg0, arg1) {
			throw new Error(getStringFromWasm0(arg0, arg1));
		},
		__wbg_error_6e48f73a840373ae: function (arg0, arg1) {
			console.error(getStringFromWasm0(arg0, arg1));
		},
		__wbg_getRandomValues_a991967cecc62f00: function () {
			return handleError(function (arg0, arg1) {
				const ret = crypto.getRandomValues(getArrayU8FromWasm0(arg0, arg1));
				return ret;
			}, arguments);
		},
		__wbg_new_37eb45aaf5eeb820: function () {
			const ret = new Array();
			return ret;
		},
		__wbg_new_cd4348290afae586: function () {
			const ret = new Object();
			return ret;
		},
		__wbg_now_463ac581d2fc7ea3: function () {
			const ret = Date.now();
			return ret;
		},
		__wbg_push_c9f4893fc209f768: function (arg0, arg1) {
			const ret = arg0.push(arg1);
			return ret;
		},
		__wbg_set_2793479888329cb6: function () {
			return handleError(function (arg0, arg1, arg2) {
				const ret = Reflect.set(arg0, arg1, arg2);
				return ret;
			}, arguments);
		},
		__wbindgen_generic_0000000000000001: function (arg0, arg1) {
			// Cast intrinsic for `Ref(String) -> Externref`.
			const ret = getStringFromWasm0(arg0, arg1);
			return ret;
		},
		__wbindgen_init_externref_table: function () {
			const table = wasm.__wbindgen_externrefs;
			table.set(0, undefined);
			table.set(1024, undefined);
			table.set(1025, null);
			table.set(1026, true);
			table.set(1027, false);
		}
	};
	return {
		__proto__: null,
		'./tnoodle_wasm_bg.js': import0
	};
}

function addToExternrefTable0(obj) {
	const idx = wasm.__externref_table_alloc();
	wasm.__wbindgen_externrefs.set(idx, obj);
	return idx;
}

function debugString(val) {
	switch (typeof val) {
		// primitive types
		case 'number':
		case 'boolean':
		case 'undefined':
			return `${val}`;
		case 'string':
			return JSON.stringify(val);
		case 'bigint':
			return `${val}n`;
		case 'symbol':
			return val.description !== undefined ? `Symbol(${val.description})` : 'Symbol';
		case 'function':
			return typeof val.name === 'string' && val.name !== '' ? `Function(${val.name})` : 'Function';
		case 'object': {
			if (val === null) {
				return 'null';
			}
			// objects
			if (Array.isArray(val)) {
				return '[' + Array.from(val, debugString).join(', ') + ']';
			}
			// errors
			if (val instanceof Error) {
				return `${val.name}: ${val.message}\n${val.stack}`;
			}

			const toStringOutput = toString.call(val);
			// Test for built-in
			const className = /\[object ([^\]]+)\]/.exec(toStringOutput)?.[1];

			// Failed to match the standard '[object ClassName]'
			if (className === undefined) {
				return toStringOutput;
			}
			if (className === 'Object') {
				// we're a user defined class or Object
				// JSON.stringify avoids problems with cycles, and is generally much
				// easier than looping through ownProperties of `val`.
				try {
					return 'Object(' + JSON.stringify(val) + ')';
				} catch (_) {
					return 'Object';
				}
			}
			// TODO we could test for more things here, like `Set`s and `Map`s.
			return className;
		}
		// Per MDN: 'This list of values is exhaustive.'
		// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/typeof#description
	}
}

function getArrayJsValueFromWasm0(ptr, len) {
	ptr = ptr >>> 0;
	const mem = getDataViewMemory0();
	const result = [];
	for (let i = ptr; i < ptr + 4 * len; i += 4) {
		result.push(wasm.__wbindgen_externrefs.get(mem.getUint32(i, true)));
	}
	wasm.__externref_drop_slice(ptr, len);
	return result;
}

function getArrayU8FromWasm0(ptr, len) {
	ptr = ptr >>> 0;
	return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
	if (
		cachedDataViewMemory0 === null ||
		cachedDataViewMemory0.buffer.detached === true ||
		(cachedDataViewMemory0.buffer.detached === undefined &&
			cachedDataViewMemory0.buffer !== wasm.memory.buffer)
	) {
		cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
	}
	return cachedDataViewMemory0;
}

function getStringFromWasm0(ptr, len) {
	ptr = ptr >>> 0;
	return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
	if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
		cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
	}
	return cachedUint8ArrayMemory0;
}

function handleError(f, args) {
	try {
		return f.apply(this, args);
	} catch (e) {
		const idx = addToExternrefTable0(e);
		wasm.__wbindgen_exn_store(idx);
	}
}

function isLikeNone(x) {
	return x === undefined || x === null;
}

function passStringToWasm0(arg, malloc, realloc) {
	if (realloc === undefined) {
		const buf = cachedTextEncoder.encode(arg);
		const ptr = malloc(buf.length, 1) >>> 0;
		getUint8ArrayMemory0()
			.subarray(ptr, ptr + buf.length)
			.set(buf);
		WASM_VECTOR_LEN = buf.length;
		return ptr;
	}

	let len = arg.length;
	let ptr = malloc(len, 1) >>> 0;

	const mem = getUint8ArrayMemory0();

	let offset = 0;

	for (; offset < len; offset++) {
		const code = arg.charCodeAt(offset);
		if (code > 0x7f) break;
		mem[ptr + offset] = code;
	}
	if (offset !== len) {
		if (offset !== 0) {
			arg = arg.slice(offset);
		}
		ptr = realloc(ptr, len, (len = offset + arg.length * 3), 1) >>> 0;
		const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
		const ret = cachedTextEncoder.encodeInto(arg, view);

		offset += ret.written;
		ptr = realloc(ptr, len, offset, 1) >>> 0;
	}

	WASM_VECTOR_LEN = offset;
	return ptr;
}

function takeFromExternrefTable0(idx) {
	const value = wasm.__wbindgen_externrefs.get(idx);
	wasm.__externref_table_dealloc(idx);
	return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
	numBytesDecoded += bytes.length;
	if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
		cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
		cachedTextDecoder.decode();
		numBytesDecoded = bytes.length;
	}
	return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
	cachedTextEncoder.encodeInto = function (arg, view) {
		const buf = cachedTextEncoder.encode(arg);
		view.set(buf);
		return {
			read: arg.length,
			written: buf.length
		};
	};
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
	wasmInstance = instance;
	wasm = instance.exports;
	wasmModule = module;
	cachedDataViewMemory0 = null;
	cachedUint8ArrayMemory0 = null;
	wasm.__wbindgen_start();
	return wasm;
}

async function __wbg_load(module, imports) {
	if (typeof Response === 'function' && module instanceof Response) {
		if (!module.ok) {
			throw new Error(
				`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`
			);
		}

		if (typeof WebAssembly.instantiateStreaming === 'function') {
			try {
				return await WebAssembly.instantiateStreaming(module, imports);
			} catch (e) {
				const validResponse = expectedResponseType(module.type);

				if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
					console.warn(
						'`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n',
						e
					);
				} else {
					throw e;
				}
			}
		}

		const bytes = await module.arrayBuffer();
		return await WebAssembly.instantiate(bytes, imports);
	} else {
		const instance = await WebAssembly.instantiate(module, imports);

		if (instance instanceof WebAssembly.Instance) {
			return { instance, module };
		} else {
			return instance;
		}
	}

	function expectedResponseType(type) {
		switch (type) {
			case 'basic':
			case 'cors':
			case 'default':
				return true;
		}
		return false;
	}
}

function initSync(module) {
	if (wasm !== undefined) return wasm;

	if (module !== undefined) {
		if (Object.getPrototypeOf(module) === Object.prototype) {
			({ module } = module);
		} else {
			console.warn('using deprecated parameters for `initSync()`; pass a single object instead');
		}
	}

	const imports = __wbg_get_imports();
	if (!(module instanceof WebAssembly.Module)) {
		module = new WebAssembly.Module(module);
	}
	const instance = new WebAssembly.Instance(module, imports);
	return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
	if (wasm !== undefined) return wasm;
	if (__wbg_init_promise === undefined) {
		__wbg_init_promise = __wbg_init_once(module_or_path);
		__wbg_init_promise.catch(() => {
			__wbg_init_promise = undefined;
		});
	}
	return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {
	if (module_or_path !== undefined) {
		if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
			({ module_or_path } = module_or_path);
		} else {
			console.warn(
				'using deprecated parameters for the initialization function; pass a single object instead'
			);
		}
	}

	if (module_or_path === undefined) {
		module_or_path = new URL('tnoodle_wasm_bg.wasm', import.meta.url);
	}
	const imports = __wbg_get_imports();

	if (
		typeof module_or_path === 'string' ||
		(typeof Request === 'function' && module_or_path instanceof Request) ||
		(typeof URL === 'function' && module_or_path instanceof URL)
	) {
		module_or_path = fetch(module_or_path);
	}

	const { instance, module } = await __wbg_load(await module_or_path, imports);

	return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
