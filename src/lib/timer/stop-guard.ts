type Id = number | string;

/**
 * Two hands that stop the timer land up to about 100 ms apart, and the first may be up again
 * before the second is down. Twice that is safe, and still too soon for anyone to mean the next
 * solve.
 */
export const STOP_MS = 200;

/** Keeps the pointers and keys of a stop from doing anything else. Pointers have a number as id. */
export class StopGuard {
	/** Those of the stop that are still down. */
	#down = new Set<Id>();
	#at = -Infinity;
	#byPointer = false;
	/** The press that stopped the solve still has a click coming; see click. */
	#swallow = false;

	/** The press that stops the solve. `ids`: its pointers or key, when their release will be seen. */
	stop(...ids: Id[]) {
		this.#down = new Set(ids);
		this.#byPointer = ids.some((id) => typeof id === 'number');
		if (this.#byPointer) this.#swallow = true;
	}

	/** The solve is over, whatever ended it. */
	ended(t: number) {
		this.#at = t;
	}

	has(id: Id): boolean {
		return this.#down.has(id);
	}

	/**
	 * Whether a press after the solve is only the rest of the stop, such as the other hand: it does
	 * nothing. So does every press until the whole stop is up again.
	 */
	partOf(t: number, id?: Id): boolean {
		if (!this.#down.size && t - this.#at >= STOP_MS) return false;
		if (id !== undefined) this.#down.add(id);
		return true;
	}

	/** For every pointerdown, before anything reacts to it. True when it is part of the stop. */
	pointerdown(e: PointerEvent, t: number, stopped: boolean): boolean {
		// A new press, but not one that belongs to the stop, may click again.
		if (e.isPrimary) {
			this.#swallow = false;
			// The first finger on the screen: all others are up, even if nobody saw it.
			for (const id of this.#down) if (typeof id === 'number') this.#down.delete(id);
		}
		const part = stopped && this.partOf(t, e.pointerId);
		if (part && this.#byPointer) this.#swallow = true;
		return part;
	}

	/** Released, or taken by the system. */
	readonly gone = (id: Id) => void this.#down.delete(id);

	/** Releases are not reported to a window in the background. */
	readonly forget = () => this.#down.clear();

	/**
	 * For every click, before anything reacts to it. Stopping brings the page's buttons back under
	 * the finger, and the browser sends the tap's click to whatever is there on release. That tap
	 * only stops the timer.
	 */
	readonly click = (e: MouseEvent) => {
		// Clicks from the keyboard or a screen reader have no detail.
		if (!this.#swallow || e.detail === 0) return;
		this.#swallow = false;
		e.preventDefault();
		e.stopPropagation();
	};
}
