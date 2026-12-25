import { pushState } from '$app/navigation';
import type { Phase } from '#lib/timer/machine.ts';

/**
 * On touch screens an inspection and a solve get a history entry of their own, so going back ends
 * them instead of leaving the page. The page passes on the phases of its timer and the events below.
 */
export class BackGuard {
	/** `leaving`: we go back ourselves to drop the entry once the solve is over. */
	#entry: 'none' | 'on' | 'leaving' = 'none';
	#phase: Phase = 'idle';
	#touching = false;
	/** The solve is over, but the finger that stopped it is still down. */
	#over = false;

	/** `onback`: the user went back during an inspection or a solve. */
	constructor(
		private touch: () => boolean,
		private onback: () => void
	) {}

	onphase(phase: Phase) {
		this.#phase = phase;
		const over = phase === 'idle' || phase === 'stopped';
		this.#over = over && this.#touching;
		if (over && !this.#touching) this.#drop();
	}

	readonly onpointerdown = () => void (this.#touching = true);

	/** On the finger's release: browsers skip entries made before a real tap. */
	readonly onpointerup = () => {
		this.#touching = false;
		if (this.#over) this.#drop();
		this.#over = false;
		this.#add();
	};

	/**
	 * The system took the touch. If it stopped the timer and becomes a back swipe, that uses up the
	 * entry; dropping it here too would leave the page. Otherwise the next solve uses it.
	 */
	readonly onpointercancel = () => {
		this.#touching = false;
		this.#over = false;
	};

	readonly onpopstate = () => {
		const back = this.#entry === 'on';
		this.#entry = 'none';
		if (back) this.onback();
		else this.#add();
	};

	#add() {
		if (!this.touch() || this.#entry !== 'none') return;
		if (this.#phase !== 'inspecting' && this.#phase !== 'running') return;
		this.#entry = 'on';
		void pushState('', {});
	}

	#drop() {
		if (this.#entry !== 'on') return;
		this.#entry = 'leaving';
		history.back();
	}
}
