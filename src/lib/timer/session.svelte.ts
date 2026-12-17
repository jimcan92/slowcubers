import { browser } from '$app/env';
import type { EventId } from './events.ts';
import { averageOf, best, bestAverage, resultOf, type Solve } from './stats.ts';

const KEY = 'slowcubers:session:v1';

/** Solves stay in this browser until accounts exist. */
class Session {
	solves = $state<Solve[]>([]);

	constructor() {
		if (!browser) return;
		try {
			const raw = localStorage.getItem(KEY);
			if (raw) this.solves = JSON.parse(raw);
		} catch {
			this.solves = [];
		}
	}

	private save() {
		if (browser) localStorage.setItem(KEY, JSON.stringify(this.solves));
	}

	forEvent(event: EventId) {
		return this.solves.filter((s) => s.event === event);
	}

	summary(event: EventId) {
		const results = this.forEvent(event).map(resultOf);
		return {
			count: results.length,
			pb: best(results),
			ao5: averageOf(results, 5),
			ao12: averageOf(results, 12),
			bestAo5: bestAverage(results, 5),
			bestAo12: bestAverage(results, 12)
		};
	}

	add(solve: Omit<Solve, 'id' | 'at'>) {
		this.solves.push({ ...solve, id: crypto.randomUUID(), at: Date.now() });
		this.save();
	}

	setPenalty(id: string, penalty: Solve['penalty']) {
		const solve = this.solves.find((s) => s.id === id);
		if (!solve) return;
		solve.penalty = penalty;
		this.save();
	}

	remove(id: string) {
		this.solves = this.solves.filter((s) => s.id !== id);
		this.save();
	}

	restore(solve: Solve) {
		if (this.solves.some((s) => s.id === solve.id)) return;
		this.solves = [...this.solves, solve].sort((a, b) => a.at - b.at);
		this.save();
	}

	clear(event: EventId) {
		this.solves = this.solves.filter((s) => s.event !== event);
		this.save();
	}
}

export const session = new Session();
