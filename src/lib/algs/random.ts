/** A number from 0 up to, but not including, 1. */
export type Random = () => number;

export const cryptoRandom: Random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** A whole number from 0 up to, but not including, `n`. */
export function randomInt(n: number, random: Random): number {
	return Math.floor(random() * n);
}

/** A shuffled copy (Fisher-Yates, so every order is equally likely). */
export function shuffled<T>(items: readonly T[], random: Random): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = randomInt(i + 1, random);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
