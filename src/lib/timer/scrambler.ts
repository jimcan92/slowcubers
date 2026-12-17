import { tnoodleKey } from './events.ts';

export type ScramblerRequest =
	| { id: number; op: 'scramble'; key: string }
	| { id: number; op: 'draw'; key: string; scramble: string };

export type ScramblerResponse =
	{ id: number; ok: true; value: string } | { id: number; ok: false; error: string };

type Pending = { resolve: (v: string) => void; reject: (e: Error) => void };

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();
/** One scramble generated ahead per tnoodle key (see prefetchScramble). */
const ahead = new Map<string, Promise<string>>();

function failAll(error: Error) {
	for (const p of pending.values()) p.reject(error);
	pending.clear();
	ahead.clear();
}

function getWorker(): Worker {
	if (worker) return worker;
	const w = new Worker(new URL('./scrambler.worker.ts', import.meta.url), { type: 'module' });
	w.onmessage = (e: MessageEvent<ScramblerResponse>) => {
		const res = e.data;
		const p = pending.get(res.id);
		if (!p) return;
		pending.delete(res.id);
		if (res.ok) p.resolve(res.value);
		else p.reject(new Error(res.error));
	};
	// A load or wasm crash: fail everything in flight and start a fresh worker next time.
	w.onerror = (e) => {
		e.preventDefault?.();
		w.terminate();
		if (worker === w) worker = undefined;
		failAll(new Error(e.message || 'Scrambler worker failed'));
	};
	worker = w;
	return w;
}

type Op = { op: 'scramble'; key: string } | { op: 'draw'; key: string; scramble: string };

function call(op: Op): Promise<string> {
	return new Promise((resolve, reject) => {
		let w: Worker;
		try {
			w = getWorker();
		} catch (err) {
			reject(err instanceof Error ? err : new Error(String(err)));
			return;
		}
		const id = ++nextId;
		pending.set(id, { resolve, reject });
		w.postMessage({ id, ...op } satisfies ScramblerRequest);
	});
}

/** A random-state scramble for a SlowCubers event id. Uses the prefetched one if there is one. */
export function getScramble(eventId: string): Promise<string> {
	const key = tnoodleKey(eventId);
	const ready = ahead.get(key);
	if (ready) {
		ahead.delete(key);
		return ready;
	}
	return call({ op: 'scramble', key });
}

/** Generate the next scramble for `eventId` in the background (no-op if one is waiting). */
export function prefetchScramble(eventId: string): void {
	const key = tnoodleKey(eventId);
	if (ahead.has(key)) return;
	const p = call({ op: 'scramble', key });
	ahead.set(key, p);
	// A failed prefetch is dropped; getScramble then asks again.
	p.catch(() => {
		if (ahead.get(key) === p) ahead.delete(key);
	});
}

/** TNoodle's SVG drawing of `scramble` applied to the solved puzzle. */
export function drawScramble(eventId: string, scramble: string): Promise<string> {
	return call({ op: 'draw', key: tnoodleKey(eventId), scramble });
}

/** Test hook: forget the worker and all state. */
export function _reset(): void {
	worker?.terminate();
	worker = undefined;
	pending.clear();
	ahead.clear();
	nextId = 0;
}
