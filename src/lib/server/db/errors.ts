/** Postgres SQLSTATE of an error, looking through Drizzle's wrapper (`cause`). */
export function pgCode(err: unknown): string | undefined {
	for (let e = err as { code?: unknown; cause?: unknown } | undefined, i = 0; e && i < 4; i++) {
		if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
		e = e.cause as typeof e;
	}
	return undefined;
}

export const isUniqueViolation = (err: unknown) => pgCode(err) === '23505';
