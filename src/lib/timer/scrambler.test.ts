import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScramblerRequest, ScramblerResponse } from './scrambler.ts';
import { _reset, drawScramble, getScramble, prefetchScramble } from './scrambler.ts';

class FakeWorker {
	static instances: FakeWorker[] = [];
	onmessage: ((e: MessageEvent<ScramblerResponse>) => void) | null = null;
	onerror: ((e: ErrorEvent) => void) | null = null;
	posted: ScramblerRequest[] = [];
	terminated = false;
	constructor(
		public url: URL,
		public options: WorkerOptions
	) {
		FakeWorker.instances.push(this);
	}
	postMessage(req: ScramblerRequest) {
		this.posted.push(req);
	}
	terminate() {
		this.terminated = true;
	}
	reply(res: ScramblerResponse) {
		this.onmessage?.({ data: res } as MessageEvent<ScramblerResponse>);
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

describe('scrambler client', () => {
	it('creates one module worker lazily and maps event ids to tnoodle keys', async () => {
		expect(FakeWorker.instances).toHaveLength(0);
		const a = getScramble('333bf');
		const b = getScramble('333oh');
		const w = only();
		expect(w.options).toEqual({ type: 'module' });
		expect(String(w.url)).toMatch(/scrambler\.worker\.ts$/);
		expect(w.posted).toEqual([
			{ id: 1, op: 'scramble', key: '333ni' },
			{ id: 2, op: 'scramble', key: '333' }
		]);
		// Replies may come in any order; ids route them.
		w.reply({ id: 2, ok: true, value: "R U R'" });
		w.reply({ id: 1, ok: true, value: 'F2 B2 Rw' });
		await expect(a).resolves.toBe('F2 B2 Rw');
		await expect(b).resolves.toBe("R U R'");
	});

	it('draws with the tnoodle key and the scramble', async () => {
		const p = drawScramble('444bf', 'Rw U');
		const w = only();
		expect(w.posted[0]).toEqual({ id: 1, op: 'draw', key: '444ni', scramble: 'Rw U' });
		w.reply({ id: 1, ok: true, value: '<svg></svg>' });
		await expect(p).resolves.toBe('<svg></svg>');
	});

	it('rejects with the worker error message', async () => {
		const p = drawScramble('333', 'nonsense');
		only().reply({ id: 1, ok: false, error: 'Invalid scramble' });
		await expect(p).rejects.toThrow('Invalid scramble');
	});

	it('fails pending calls on a worker crash and starts a new worker next time', async () => {
		const p = getScramble('333');
		const w = only();
		w.crash('boom');
		await expect(p).rejects.toThrow('boom');
		expect(w.terminated).toBe(true);
		const q = getScramble('222');
		expect(FakeWorker.instances).toHaveLength(2);
		FakeWorker.instances[1].reply({ id: 2, ok: true, value: 'R U' });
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
		await expect(getScramble('333')).rejects.toThrow('no workers');
	});

	it('prefetch: the next getScramble for the same puzzle reuses it, once', async () => {
		prefetchScramble('333');
		prefetchScramble('333oh'); // same tnoodle key: no second request
		const w = only();
		expect(w.posted).toHaveLength(1);
		w.reply({ id: 1, ok: true, value: 'D L' });
		await expect(getScramble('333oh')).resolves.toBe('D L');
		expect(w.posted).toHaveLength(1);
		// Used up: the next call asks the worker again.
		const next = getScramble('333');
		expect(w.posted).toHaveLength(2);
		w.reply({ id: 2, ok: true, value: 'B' });
		await expect(next).resolves.toBe('B');
	});

	it('prefetch for another event is not used', () => {
		prefetchScramble('222');
		getScramble('333');
		expect(only().posted.map((r) => r.op === 'scramble' && r.key)).toEqual(['222', '333']);
	});

	it('a failed prefetch is dropped and fetched again', async () => {
		prefetchScramble('333');
		const w = only();
		w.reply({ id: 1, ok: false, error: 'oops' });
		await Promise.resolve();
		await Promise.resolve();
		const p = getScramble('333');
		expect(w.posted).toHaveLength(2);
		w.reply({ id: 2, ok: true, value: 'U' });
		await expect(p).resolves.toBe('U');
	});
});
