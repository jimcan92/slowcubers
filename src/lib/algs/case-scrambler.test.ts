import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaseScramblerRequest, CaseScramblerResponse } from './case-scrambler.ts';
import { _reset, getCaseScramble, getSolution, prefetchCaseScramble } from './case-scrambler.ts';
import { applyAlg, isSolved, SOLVED } from './cube.ts';
import { caseOf } from './recognise.ts';

class FakeWorker {
	static instances: FakeWorker[] = [];
	onmessage: ((e: MessageEvent<CaseScramblerResponse>) => void) | null = null;
	onerror: ((e: ErrorEvent) => void) | null = null;
	posted: CaseScramblerRequest[] = [];
	terminated = false;
	constructor(
		public url: URL,
		public options: WorkerOptions
	) {
		FakeWorker.instances.push(this);
	}
	postMessage(req: CaseScramblerRequest) {
		this.posted.push(req);
	}
	terminate() {
		this.terminated = true;
	}
	reply(res: CaseScramblerResponse) {
		this.onmessage?.({ data: res } as MessageEvent<CaseScramblerResponse>);
	}
	crash(message: string) {
		this.onerror?.({ message, preventDefault() {} } as ErrorEvent);
	}
}

const only = () => {
	expect(FakeWorker.instances).toHaveLength(1);
	return FakeWorker.instances[0];
};

beforeEach(() => {
	FakeWorker.instances = [];
	vi.stubGlobal('Worker', FakeWorker);
	_reset();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('case scrambler client', () => {
	it('creates one module worker lazily and routes replies by id', async () => {
		expect(FakeWorker.instances).toHaveLength(0);
		const a = getCaseScramble('oll-1');
		const b = getCaseScramble('pll-t');
		const w = only();
		expect(w.options).toEqual({ type: 'module' });
		expect(String(w.url)).toMatch(/case-scrambler\.worker\.ts$/);
		expect(w.posted).toEqual([
			{ id: 1, caseId: 'oll-1' },
			{ id: 2, caseId: 'pll-t' }
		]);
		w.reply({ id: 2, ok: true, value: "R U R'" });
		w.reply({ id: 1, ok: true, value: 'F2 B2' });
		await expect(a).resolves.toBe('F2 B2');
		await expect(b).resolves.toBe("R U R'");
	});

	it('rejects with the error message of the worker', async () => {
		const p = getCaseScramble('nonsense');
		only().reply({ id: 1, ok: false, error: 'No such case: nonsense' });
		await expect(p).rejects.toThrow('No such case: nonsense');
	});

	it('fails what is pending on a crash and starts a new worker next time', async () => {
		const p = getCaseScramble('oll-1');
		prefetchCaseScramble('oll-2');
		const w = only();
		w.crash('boom');
		await expect(p).rejects.toThrow('boom');
		expect(w.terminated).toBe(true);
		// The prefetched one died with its worker, so this asks the new one.
		const q = getCaseScramble('oll-2');
		expect(FakeWorker.instances).toHaveLength(2);
		w.crash('late news from the old worker');
		FakeWorker.instances[1].reply({ id: 3, ok: true, value: 'R U' });
		await expect(q).resolves.toBe('R U');
	});

	it('rejects when the worker cannot be created', async () => {
		vi.stubGlobal(
			'Worker',
			class {
				constructor() {
					throw new Error('no workers');
				}
			}
		);
		await expect(getCaseScramble('oll-1')).rejects.toThrow('no workers');
	});

	it('uses a prefetched scramble once', async () => {
		prefetchCaseScramble('oll-1');
		prefetchCaseScramble('oll-1');
		const w = only();
		expect(w.posted).toHaveLength(1);
		w.reply({ id: 1, ok: true, value: 'D L' });
		await expect(getCaseScramble('oll-1')).resolves.toBe('D L');
		expect(w.posted).toHaveLength(1);
		const next = getCaseScramble('oll-1');
		expect(w.posted).toHaveLength(2);
		w.reply({ id: 2, ok: true, value: 'B' });
		await expect(next).resolves.toBe('B');
	});

	it('uses a prefetched scramble only for its own case', async () => {
		prefetchCaseScramble('oll-1');
		const other = getCaseScramble('oll-2');
		const w = only();
		expect(w.posted).toMatchObject([{ caseId: 'oll-1' }, { caseId: 'oll-2' }]);
		w.reply({ id: 1, ok: true, value: 'D L' });
		w.reply({ id: 2, ok: true, value: 'B' });
		await expect(other).resolves.toBe('B');
		await expect(getCaseScramble('oll-1')).resolves.toBe('D L');
		expect(w.posted).toHaveLength(2);
	});

	it('drops a failed prefetch and asks again', async () => {
		prefetchCaseScramble('oll-1');
		const w = only();
		w.reply({ id: 1, ok: false, error: 'oops' });
		await Promise.resolve();
		await Promise.resolve();
		const p = getCaseScramble('oll-1');
		expect(w.posted).toHaveLength(2);
		w.reply({ id: 2, ok: true, value: 'U' });
		await expect(p).resolves.toBe('U');
	});
});

describe('solutions', () => {
	it('come from the same worker, which goes on after an error', async () => {
		const p = getSolution(SOLVED);
		expect(only().posted).toEqual([{ id: 1, state: SOLVED }]);
		only().reply({ id: 1, ok: false, error: 'Not a cube state' });
		await expect(p).rejects.toThrow('Not a cube state');
		const q = getSolution(SOLVED);
		only().reply({ id: 2, ok: true, value: '' });
		await expect(q).resolves.toBe('');
	});
});

describe('case scrambler worker', () => {
	it('answers with a scramble of the case, or an error', async () => {
		const self = {
			onmessage: (_: { data: CaseScramblerRequest }) => {},
			postMessage: vi.fn<(res: CaseScramblerResponse) => void>()
		};
		vi.stubGlobal('self', self);
		await import('./case-scrambler.worker.ts');

		self.onmessage({ data: { id: 1, caseId: 'f2l-7' } });
		const res = self.postMessage.mock.calls[0][0];
		expect(res).toMatchObject({ id: 1, ok: true });
		const scramble = res.ok ? res.value : '';
		expect(caseOf('f2l', applyAlg(SOLVED, scramble))?.id).toBe('f2l-7');

		self.onmessage({ data: { id: 2, caseId: 'f2l-99' } });
		expect(self.postMessage).toHaveBeenLastCalledWith({
			id: 2,
			ok: false,
			error: 'No such case: f2l-99'
		});

		const state = applyAlg(SOLVED, "R U M' F2 r");
		self.onmessage({ data: { id: 3, state } });
		const solved = self.postMessage.mock.lastCall![0];
		expect(solved).toMatchObject({ id: 3, ok: true });
		expect(isSolved(applyAlg(state, solved.ok ? solved.value : ''))).toBe(true);
	});
});
