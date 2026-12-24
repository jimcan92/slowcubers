import { ALG_SETS, findSet, type AlgSet, type AlgSetId } from './sets.ts';

/** What the practice page opens with. */
export interface PracticeChoice {
	/** The last set used. */
	set: AlgSetId;
	/** The picked cases of each set. A set that is not here has all of them picked. */
	picks: Partial<Record<AlgSetId, string[]>>;
}

const KEY = 'slowcubers:practice';

/** The saved choice; whatever is not understood in it falls back to the first set and all cases. */
export function readChoice(storage: Pick<Storage, 'getItem'> = localStorage): PracticeChoice {
	let saved: { set?: unknown; picks?: Record<string, unknown> } | null = null;
	try {
		saved = JSON.parse(storage.getItem(KEY) ?? 'null');
	} catch {
		// As if nothing was saved.
	}
	const picks: PracticeChoice['picks'] = {};
	for (const { id, cases } of ALG_SETS) {
		const ids = saved?.picks?.[id];
		if (!Array.isArray(ids)) continue;
		const known = cases.map((c) => c.id).filter((c) => ids.includes(c));
		if (known.length) picks[id] = known;
	}
	const set = typeof saved?.set === 'string' ? findSet(saved.set) : undefined;
	return { set: (set ?? ALG_SETS[0]).id, picks };
}

export function saveChoice(
	choice: PracticeChoice,
	storage: Pick<Storage, 'setItem'> = localStorage
): void {
	try {
		storage.setItem(KEY, JSON.stringify(choice));
	} catch {
		// Storage is full or blocked: it holds until the page is closed.
	}
}

export function pickedOf(choice: PracticeChoice, set: AlgSet): string[] {
	const ids = choice.picks[set.id];
	return ids?.length ? ids : set.cases.map((c) => c.id);
}

/** The choice with these cases of a set picked. All of them, or none, is the same as nothing saved. */
export function withPicked(choice: PracticeChoice, set: AlgSet, ids: string[]): PracticeChoice {
	const picks = { ...choice.picks };
	if (ids.length && ids.length < set.cases.length) picks[set.id] = ids;
	else delete picks[set.id];
	return { ...choice, picks };
}

/**
 * Change the choice as it is saved now, as another tab may have changed it since. `held` is what this
 * page has, for a browser that saves nothing.
 */
export function changeChoice(
	held: PracticeChoice,
	change: (choice: PracticeChoice) => PracticeChoice,
	storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): PracticeChoice {
	let saved = false;
	try {
		saved = storage.getItem(KEY) !== null;
	} catch {
		// Blocked.
	}
	const next = change(saved ? readChoice(storage) : held);
	saveChoice(next, storage);
	return next;
}
