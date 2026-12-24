/** A scramble for a case, or the solution of a state (see cube.ts). */
type Job = { caseId: string } | { state: string };
export type CaseScramblerRequest = { id: number } & Job;

export type CaseScramblerResponse =
	{ id: number; ok: true; value: string } | { id: number; ok: false; error: string };

type Pending = { resolve: (v: string) => void; reject: (e: Error) => void };

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();
/** One scramble made ahead per case (see prefetchCaseScramble). */
const ahead = new Map<string, Promise<string>>();

function failAll(error: Error) {
	for (const p of pending.values()) p.reject(error);
	pending.clear();
	ahead.clear();
}

function getWorker(): Worker {
	if (worker) return worker;
	const w = new Worker(new URL('./case-scrambler.worker.ts', import.meta.url), { type: 'module' });
	w.onmessage = (e: MessageEvent<CaseScramblerResponse>) => {
		const res = e.data;
		const p = pending.get(res.id);
		if (!p) return;
		pending.delete(res.id);
		if (res.ok) p.resolve(res.value);
		else p.reject(new Error(res.error));
	};
	// A load failure or crash: fail everything in flight and start a fresh worker next time.
	w.onerror = (e) => {
		e.preventDefault?.();
		w.terminate();
		// Late news from a worker that was replaced must not fail the new one's requests.
		if (worker !== w) return;
		worker = undefined;
		failAll(new Error(e.message || 'Case scrambler worker failed'));
	};
	worker = w;
	return w;
}

function call(job: Job): Promise<string> {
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
		w.postMessage({ id, ...job } satisfies CaseScramblerRequest);
	});
}

/** A scramble that gives this case. Uses the prefetched one if there is one. */
export function getCaseScramble(caseId: string): Promise<string> {
	const ready = ahead.get(caseId);
	if (ready) {
		ahead.delete(caseId);
		return ready;
	}
	return call({ caseId });
}

/** Make a scramble for this case in the background (no-op if one is waiting). */
export function prefetchCaseScramble(caseId: string): void {
	if (ahead.has(caseId)) return;
	const p = call({ caseId });
	ahead.set(caseId, p);
	// A failed prefetch is dropped; getCaseScramble then asks again.
	p.catch(() => {
		if (ahead.get(caseId) === p) ahead.delete(caseId);
	});
}

/** Moves that solve this state. */
export function getSolution(state: string): Promise<string> {
	return call({ state });
}

/** Test hook: forget the worker and all state. */
export function _reset(): void {
	worker?.terminate();
	worker = undefined;
	pending.clear();
	ahead.clear();
	nextId = 0;
}
