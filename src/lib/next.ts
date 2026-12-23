/**
 * Pages that a login or the onboarding may return to. A fixed list, not "any local path", so
 * `?next=` can never send anyone to another site or to an unexpected page.
 */
const RETURN_PATHS = [
	/^\/friends$/,
	/^\/friends\/[A-Za-z0-9_]{3,20}$/,
	/^\/friends\/add\/[A-Za-z0-9_-]{24}$/,
	/^\/leaderboards\/friends$/
];

/** The path when it is one a login may return to, else null. */
export function safeNext(path: string | null | undefined): string | null {
	return path && RETURN_PATHS.some((re) => re.test(path)) ? path : null;
}

/** `page`, with the way back when there is one. */
export function withNext(page: '/login' | '/welcome', path: string | null | undefined): string {
	const next = safeNext(path);
	return next ? `${page}?next=${encodeURIComponent(next)}` : page;
}
