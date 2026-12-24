/// <reference lib="webworker" />
// Module worker that runs the solver. Building its tables takes a moment (longer on a phone), so
// that never happens on the UI thread. Requests are handled one at a time, in order.
import min2phase from '#lib/vendor/min2phase/min2phase.js';
import type { CaseScramblerRequest, CaseScramblerResponse } from './case-scrambler.ts';
import { caseScramble, solution } from './scramble.ts';
import { findCase } from './sets.ts';

declare const self: DedicatedWorkerGlobalScope;

min2phase.initFull();

function answer(req: CaseScramblerRequest): string {
	if ('state' in req) return solution(req.state);
	const found = findCase(req.caseId);
	if (!found) throw new Error(`No such case: ${req.caseId}`);
	return caseScramble(found);
}

self.onmessage = (e: MessageEvent<CaseScramblerRequest>) => {
	const { id } = e.data;
	let res: CaseScramblerResponse;
	try {
		res = { id, ok: true, value: answer(e.data) };
	} catch (err) {
		res = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
	}
	self.postMessage(res);
};
