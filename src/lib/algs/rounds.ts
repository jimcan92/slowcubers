import { cryptoRandom, randomInt, shuffled, type Random } from './random.ts';

/** Gives case ids in shuffled rounds: each picked case once before any of them repeats. */
export class Rounds {
	#random: Random;
	#cases: string[] = [];
	/** What is left of this round, and what it has given already. */
	#left: string[] = [];
	#given = new Set<string>();
	#last: string | undefined;

	constructor(ids: Iterable<string>, random: Random = cryptoRandom) {
		this.#random = random;
		this.setCases(ids);
	}

	/**
	 * Change the pick without starting over: dropped cases leave the current round, and new ones join
	 * what is left of it.
	 */
	setCases(ids: Iterable<string>): void {
		this.#cases = [...new Set(ids)];
		const added = this.#cases.filter((id) => !this.#left.includes(id) && !this.#given.has(id));
		this.#left = this.#left.filter((id) => this.#cases.includes(id));
		if (added.length) this.#left = shuffled([...this.#left, ...added], this.#random);
	}

	/** The next case id, or undefined if none is picked. */
	next(): string | undefined {
		if (!this.#left.length) this.#startRound();
		const id = this.#left.shift();
		if (id === undefined) return undefined;
		this.#given.add(id);
		this.#last = id;
		return id;
	}

	#startRound(): void {
		const round = shuffled(this.#cases, this.#random);
		// The last case of a round may not open the next one.
		if (round.length > 1 && round[0] === this.#last) {
			const other = 1 + randomInt(round.length - 1, this.#random);
			[round[0], round[other]] = [round[other], round[0]];
		}
		this.#left = round;
		this.#given.clear();
	}
}
