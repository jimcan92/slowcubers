// Only what SlowCubers uses.
export interface Search {
	/**
	 * Moves that solve `facelets`, separated by spaces, or "Error n". With `lastAxisFilter` the last
	 * move is not on that axis: 0 for U and D, 1 for R and L, 2 for F and B.
	 */
	solution(
		facelets: string,
		maxDepth?: number,
		probeMax?: number,
		probeMin?: number,
		verbose?: number,
		firstAxisFilter?: number,
		lastAxisFilter?: number
	): string;
}

declare const min2phase: {
	Search: new () => Search;
	/** Build all tables now instead of during the first solves. */
	initFull(): void;
};
export default min2phase;
