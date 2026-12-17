/// <reference lib="webworker" />
// Module worker that runs tnoodle-rs (wasm). Its calls block for up to ~1 s
// (table builds on the first 4x4/BLD scramble), so they never run on the UI thread.
// Requests are handled one at a time, in order.
import init, { drawScramble, scramble } from '#lib/vendor/tnoodle/tnoodle_wasm.js';
import wasmUrl from '#lib/vendor/tnoodle/tnoodle_wasm_bg.wasm?url';
import type { ScramblerRequest, ScramblerResponse } from './scrambler.ts';

declare const self: DedicatedWorkerGlobalScope;

const ready = init({ module_or_path: wasmUrl });

self.onmessage = async (e: MessageEvent<ScramblerRequest>) => {
	const req = e.data;
	let res: ScramblerResponse;
	try {
		await ready;
		const value = req.op === 'scramble' ? scramble(req.key) : drawScramble(req.key, req.scramble);
		res = { id: req.id, ok: true, value };
	} catch (err) {
		res = { id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) };
	}
	self.postMessage(res);
};
