import {
	INSPECTION_MS,
	TimerMachine,
	type Phase,
	type SolveResult,
	type Warning
} from '#lib/timer/machine.ts';
import { formatResult, PB_LABEL, type Beaten, type PbKind } from '#lib/timer/stats.ts';
import { StopGuard } from '#lib/timer/stop-guard.ts';

/** Read when needed, so pass getters for what may change. */
export interface ClockOptions {
	readonly inspection: boolean;
	/** True until a scramble is shown: the timer cannot start. */
	readonly disabled: boolean;
	readonly sound: boolean;
	/** Show "Solving" instead of the running time. Inspection and the final time still show. */
	readonly hideTime: boolean;
	/** How long to hold before the timer is ready. */
	readonly holdMs: number;
	/** Shown in place of the result after a stop, e.g. once a penalty is edited. */
	readonly stoppedText?: string;
	/** Records the solve on display beat, none once it is edited; undefined until that is known. */
	readonly records?: Beaten;
	/** Clock override for tests; the default uses event timestamps and performance.now(). */
	readonly now?: () => number;
	/** The timer itself, when it can have the focus: Space and Enter on it are for the timer. */
	readonly button?: HTMLElement;
	readonly onsolve?: (result: SolveResult) => void;
	readonly onphase?: (phase: Phase) => void;
}

const names = (kinds: PbKind[], sep: string) => kinds.map((k) => PB_LABEL[k]).join(sep);

export const menuOpen = () => !!document.querySelector('details.dropdown[open]');

/**
 * What every timer on screen has in common: the machine with its cues, texts and keys. The
 * component adds the pointers. Make it while the component is set up, as it has effects.
 */
export class SolveClock {
	phase = $state<Phase>('idle');
	/** The last inspection warning. */
	warning = $state('');
	/** For screen readers: the result, and then the records it beat. */
	announce = $state('');
	announceRecords = $state('');
	/** A new PB, for a second. */
	celebrating = $state(false);
	/** The rest of a stop does nothing. */
	readonly stops = new StopGuard();

	#runningMs = $state(0);
	#inspectionMs = $state(0);
	#result = $state<SolveResult | null>(null);
	/** A result was on display when the current press began. */
	#hadResult = false;
	/** The solve just made has not been checked for records yet: it can celebrate, once. */
	#fresh = false;
	#raf = 0;
	#holdTimer: ReturnType<typeof setTimeout> | undefined;
	#audio: AudioContext | undefined;
	#machine: TimerMachine;

	readonly active = $derived(this.phase !== 'idle' && this.phase !== 'stopped');
	readonly #shown = $derived.by(() => (this.phase === 'stopped' ? this.opts.records : undefined));
	readonly pbText = $derived(names(this.#shown?.pbs ?? [], ' · '));
	readonly sessionText = $derived(names(this.#shown?.session ?? [], ' · '));
	readonly secondsLeft = $derived(Math.ceil((INSPECTION_MS - this.#inspectionMs) / 1000));
	readonly #fromInspection = $derived(
		this.phase === 'inspecting' ||
			((this.phase === 'holding' || this.phase === 'ready') && this.#inspectionMs > 0)
	);

	/** The large text. */
	readonly display = $derived.by(() => {
		const { phase } = this;
		const result = this.#result;
		if (this.#fromInspection) return this.secondsLeft > 0 ? String(this.secondsLeft) : '+2';
		if (phase === 'running' && this.opts.hideTime) return 'Solving';
		if (phase === 'running') return formatResult(Math.floor(this.#runningMs / 10) * 10);
		if (phase === 'stopped' && result) {
			if (this.opts.stoppedText) return this.opts.stoppedText;
			if (result.penalty === 'dnf') return 'DNF';
			return result.penalty === 'plus2'
				? `${formatResult(result.timeMs + 2000)}+`
				: formatResult(result.timeMs);
		}
		return '0.00';
	});

	/** The text for the phase; none at rest, when it says how to start. */
	readonly label = $derived.by(() => {
		switch (this.phase) {
			case 'inspecting':
				return this.secondsLeft > 0
					? `Inspecting ${this.secondsLeft}`
					: 'Inspecting: start now (+2)';
			case 'holding':
				return 'Hold…';
			case 'ready':
				return 'Release to start';
			case 'running':
				return 'Solving';
		}
	});

	constructor(private opts: ClockOptions) {
		this.#machine = new TimerMachine({
			now: this.#now,
			onChange: (p) => this.opts.onphase?.(p),
			onWarning: (seconds) => this.#warn(seconds),
			onSolve: (r) => this.#solved(r)
		});

		$effect(() => {
			const { records } = this.opts;
			if (!records || !this.#fresh) return;
			this.#fresh = false;
			const { pbs, session } = records;
			if (pbs.length) this.celebrating = true;
			this.announceRecords = [
				pbs.length && `New PB: ${names(pbs, ', ')}`,
				session.length && `Session best: ${names(session, ', ')}`
			]
				.filter(Boolean)
				.join('. ');
		});

		// Over after a second, or at once when it is no PB any more, so it never plays twice.
		$effect(() => {
			if (!this.celebrating) return;
			if (!this.pbText) {
				this.celebrating = false;
				return;
			}
			const t = setTimeout(() => (this.celebrating = false), 1000);
			return () => clearTimeout(t);
		});

		$effect(() => () => {
			cancelAnimationFrame(this.#raf);
			clearTimeout(this.#holdTimer);
			this.#audio?.close().catch(() => {});
		});
	}

	#now = () => this.opts.now?.() ?? performance.now();

	/** When an event happened. */
	stamp(e: Event): number {
		if (this.opts.now) return this.opts.now();
		const t = performance.now();
		// event.timeStamp shares performance.now()'s origin; distrust it if it disagrees.
		return e.timeStamp > 0 && t - e.timeStamp >= 0 && t - e.timeStamp < 100 ? e.timeStamp : t;
	}

	#beep(freq: number) {
		if (!this.opts.sound) return;
		try {
			const audio = (this.#audio ??= new AudioContext());
			const osc = audio.createOscillator();
			const gain = audio.createGain();
			osc.frequency.value = freq;
			gain.gain.value = 0.15;
			osc.connect(gain).connect(audio.destination);
			osc.start();
			osc.stop(audio.currentTime + 0.15);
		} catch {
			// No WebAudio: the text and vibration cues still show.
		}
	}

	#warn(seconds: Warning) {
		this.warning = `${seconds} seconds`;
		this.#beep(seconds === 8 ? 660 : 880);
		navigator.vibrate?.(seconds === 8 ? 100 : [100, 80, 100]);
	}

	#solved(r: SolveResult) {
		this.#result = r;
		this.stops.ended(this.#now());
		this.#fresh = true;
		const text =
			r.penalty === 'dnf' ? 'DNF' : formatResult(r.timeMs + (r.penalty === 'plus2' ? 2000 : 0));
		this.announce =
			r.penalty === 'plus2' ? `Time ${text}, including a 2 second penalty` : `Time ${text}`;
		this.opts.onsolve?.(r);
	}

	#sync() {
		const t = this.#now();
		this.phase = this.#machine.phase;
		this.#runningMs = this.#machine.elapsed(t);
		this.#inspectionMs = this.#machine.inspectionElapsed(t);
		if (!this.#machine.active) cancelAnimationFrame(this.#raf);
		if (this.phase !== 'inspecting' && this.phase !== 'holding' && this.phase !== 'ready')
			this.warning = '';
	}

	#frame = () => {
		this.#machine.tick(this.#now());
		this.#sync();
		if (this.#machine.active) this.#raf = requestAnimationFrame(this.#frame);
	};

	#loop() {
		cancelAnimationFrame(this.#raf);
		this.#raf = requestAnimationFrame(this.#frame);
	}

	press(t: number) {
		const machine = this.#machine;
		if (this.opts.disabled && !machine.active) return;
		if (!machine.active) {
			this.#hadResult = machine.phase === 'stopped';
			machine.inspection = this.opts.inspection;
			machine.holdMs = this.opts.holdMs;
			this.announce = '';
			this.announceRecords = '';
			this.#fresh = false;
			this.celebrating = false;
			if (this.opts.sound && !this.#audio) {
				try {
					this.#audio = new AudioContext();
				} catch {
					// ignore
				}
			}
		}
		machine.press(t);
		if (machine.phase === 'holding') {
			clearTimeout(this.#holdTimer);
			this.#holdTimer = setTimeout(() => {
				machine.tick(this.#now());
				this.#sync();
			}, machine.holdMs);
		}
		this.#sync();
		if (machine.active) this.#loop();
	}

	/** `lost`: the system took the touch, so never start. */
	release(t: number, lost = false) {
		clearTimeout(this.#holdTimer);
		this.#machine.release(t, lost);
		this.#sync();
		if (this.#machine.active) this.#loop();
	}

	/** The press that stops the solve. `ids`: see StopGuard. */
	stop(t: number, ...ids: (number | string)[]) {
		this.stops.stop(...ids);
		this.press(t);
	}

	/** Abandon an inspection or hold; a running solve goes on. */
	cancel() {
		clearTimeout(this.#holdTimer);
		this.#machine.cancel();
		this.#sync();
	}

	/** Back in the browser stops a running solve, as any key does, and abandons an inspection. */
	back() {
		if (this.#machine.phase === 'running') this.stop(this.#now());
		else this.cancel();
	}

	/**
	 * The press that began while the timer was at rest became a swipe: undo it, and show the result
	 * it replaced again. False once the hold is ready, or if the timer runs: the touch stays ours.
	 */
	yieldPress(): boolean {
		const machine = this.#machine;
		// The hold may be long enough already, with its timeout still on the way.
		machine.tick(this.#now());
		if (machine.phase === 'ready' || machine.phase === 'running') {
			this.#sync();
			return false;
		}
		if (!machine.active) return true;
		this.cancel();
		if (this.#hadResult) {
			machine.phase = 'stopped';
			this.#sync();
			this.opts.onphase?.('stopped');
		}
		return true;
	}

	#isField(target: EventTarget | null): boolean {
		// Behind an open dialog or menu, Space does not reach the timer.
		if (document.querySelector('dialog[open]') || menuOpen()) return true;
		const el = target as HTMLElement | null;
		if (!el || el === this.opts.button || !el.closest) return false;
		return !!el.closest(
			'input, select, textarea, button, a, [role="button"], dialog, summary, [contenteditable]'
		);
	}

	#isTimerKey(e: KeyboardEvent): boolean {
		if (e.code === 'Space' || e.key === ' ') return !this.#isField(e.target);
		return e.key === 'Enter' && !!this.opts.button && e.target === this.opts.button;
	}

	/** For every key on the page. */
	readonly keydown = (e: KeyboardEvent) => {
		const { stops } = this;
		const t = this.stamp(e);
		const key = e.code || e.key;
		// Not one whose release a Mac does not report: held with Cmd, and Caps Lock.
		const ids = e.metaKey || e.key === 'CapsLock' ? [] : [key];
		const modifier = ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key);
		if (this.#machine.phase === 'running') {
			if (modifier) return;
			e.preventDefault();
			this.stop(t, ...ids);
			return;
		}
		// Pressed anew, so it was released, even if nobody saw it.
		if (!e.repeat) stops.gone(key);
		if (!modifier && this.#machine.phase === 'stopped' && stops.partOf(t, ids[0])) {
			e.preventDefault();
			return;
		}
		if (e.key === 'Escape') {
			if (this.#machine.active) {
				e.preventDefault();
				this.cancel();
			}
			return;
		}
		if (!this.#isTimerKey(e)) return;
		e.preventDefault();
		if (!e.repeat) this.press(t);
	};

	readonly keyup = (e: KeyboardEvent) => {
		this.stops.gone(e.code || e.key);
		if (!this.#isTimerKey(e)) return;
		e.preventDefault();
		this.release(this.stamp(e));
	};
}
