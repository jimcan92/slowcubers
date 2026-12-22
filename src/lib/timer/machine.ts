/** Stackmat-style timer with WCA inspection (A3/A4). Pure: no DOM, injectable clock. */

export type Phase = 'idle' | 'inspecting' | 'holding' | 'ready' | 'running' | 'stopped';
export type Penalty = 'none' | 'plus2' | 'dnf';

export interface SolveResult {
	timeMs: number;
	penalty: Penalty;
	inspectionMs: number | null;
}

export const INSPECTION_MS = 15_000;
export const DNF_AFTER_MS = 17_000;
export const HOLD_MS = 300;
export const WARNINGS = [8, 12] as const;
export type Warning = (typeof WARNINGS)[number];

/** Penalty for starting the solve after `ms` of inspection. */
export function inspectionPenalty(ms: number): Penalty {
	if (ms < INSPECTION_MS) return 'none';
	if (ms < DNF_AFTER_MS) return 'plus2';
	return 'dnf';
}

export interface MachineOptions {
	now?: () => number;
	inspection?: boolean;
	holdMs?: number;
	onChange?: (phase: Phase) => void;
	onWarning?: (seconds: Warning) => void;
	onSolve?: (result: SolveResult) => void;
}

export class TimerMachine {
	phase: Phase = 'idle';
	inspection: boolean;
	holdMs: number;
	result: SolveResult | null = null;
	/** Warnings already given in the current inspection. */
	warned = new Set<Warning>();

	private now: () => number;
	private opts: MachineOptions;
	private inspectionStart = 0;
	private holdStart = 0;
	private holdFrom: 'idle' | 'inspecting' = 'idle';
	private startAt = 0;
	private stopAt = 0;
	/** The release that belongs to the press which started inspection or stopped the timer. */
	private ignoreRelease = false;

	constructor(opts: MachineOptions = {}) {
		this.opts = opts;
		this.now = opts.now ?? (() => performance.now());
		this.inspection = opts.inspection ?? true;
		this.holdMs = opts.holdMs ?? HOLD_MS;
	}

	private set(phase: Phase) {
		if (this.phase === phase) return;
		this.phase = phase;
		this.opts.onChange?.(phase);
	}

	get active(): boolean {
		return this.phase !== 'idle' && this.phase !== 'stopped';
	}

	/** Milliseconds of inspection used so far (0 when not inspecting). */
	inspectionElapsed(t = this.now()): number {
		if (this.phase === 'inspecting' || (this.holdFrom === 'inspecting' && this.isHolding)) {
			return Math.max(0, t - this.inspectionStart);
		}
		return 0;
	}

	/** Running time (or the final time once stopped). */
	elapsed(t = this.now()): number {
		if (this.phase === 'running') return Math.max(0, t - this.startAt);
		if (this.phase === 'stopped') return this.result?.timeMs ?? 0;
		return 0;
	}

	private get isHolding() {
		return this.phase === 'holding' || this.phase === 'ready';
	}

	/** Key down / pointer down. */
	press(t = this.now()) {
		switch (this.phase) {
			case 'running':
				this.stop(t);
				return;
			case 'idle':
			case 'stopped':
				this.result = null;
				if (this.inspection) {
					this.inspectionStart = t;
					this.warned = new Set();
					this.ignoreRelease = true;
					this.set('inspecting');
				} else {
					this.beginHold(t, 'idle');
				}
				return;
			case 'inspecting':
				if (this.tick(t)) return;
				this.beginHold(t, 'inspecting');
				return;
		}
	}

	/** Key up / pointer up. `lost`: the system took the touch (a back swipe), so never start. */
	release(t = this.now(), lost = false) {
		if (this.ignoreRelease) {
			this.ignoreRelease = false;
			return;
		}
		if (!this.isHolding) return;
		if (this.tick(t)) return;
		if (!lost && t - this.holdStart >= this.holdMs) {
			this.start(t);
		} else {
			this.set(this.holdFrom);
		}
	}

	/** Escape: abandon inspection or a hold without recording anything. */
	cancel() {
		if (this.phase === 'inspecting' || this.isHolding) {
			this.ignoreRelease = false;
			this.warned = new Set();
			this.holdFrom = 'idle';
			this.set('idle');
		}
	}

	/**
	 * Advance time-driven transitions: hold → ready, inspection warnings, auto-DNF at 17 s.
	 * Returns true when inspection ran out and the solve was recorded as DNF.
	 */
	tick(t = this.now()): boolean {
		const inspecting =
			this.phase === 'inspecting' || (this.holdFrom === 'inspecting' && this.isHolding);
		if (inspecting) {
			const used = t - this.inspectionStart;
			for (const w of WARNINGS) {
				if (used >= w * 1000 && !this.warned.has(w)) {
					this.warned.add(w);
					this.opts.onWarning?.(w);
				}
			}
			if (used >= DNF_AFTER_MS) {
				this.finish({ timeMs: 0, penalty: 'dnf', inspectionMs: DNF_AFTER_MS });
				return true;
			}
		}
		if (this.phase === 'holding' && t - this.holdStart >= this.holdMs) this.set('ready');
		return false;
	}

	private beginHold(t: number, from: 'idle' | 'inspecting') {
		this.ignoreRelease = false;
		this.holdStart = t;
		this.holdFrom = from;
		this.set('holding');
	}

	private start(t: number) {
		this.startAt = t;
		this.set('running');
	}

	private stop(t: number) {
		this.stopAt = t;
		const inspectionMs =
			this.holdFrom === 'inspecting' ? this.startAt - this.inspectionStart : null;
		this.ignoreRelease = true;
		this.finish({
			timeMs: Math.round(this.stopAt - this.startAt),
			penalty: inspectionMs === null ? 'none' : inspectionPenalty(inspectionMs),
			inspectionMs: inspectionMs === null ? null : Math.round(inspectionMs)
		});
	}

	private finish(result: SolveResult) {
		this.result = result;
		this.holdFrom = 'idle';
		this.set('stopped');
		this.opts.onSolve?.(result);
	}
}
