/** One-off messages passed in the URL as `?notice=<key>` (e.g. after a redirect). */
export const NOTICES: Record<
	string,
	{ path: string; message: string; kind: 'info' | 'success' | 'error' }
> = {
	under13: {
		path: '/',
		message:
			'Sorry — you must be 13 or older to make an account. You can still use the timer without one.',
		kind: 'info'
	},
	deleted: {
		path: '/',
		message: 'Your account is scheduled for deletion. Log in within 7 days to restore it.',
		kind: 'info'
	},
	/** From the service worker, when a page that needs the server is opened offline. */
	offline: {
		path: '/',
		message: 'That page needs an internet connection. The timer and your stats work offline.',
		kind: 'info'
	},
	signed_out_everywhere: {
		path: '/login',
		message: "You've been logged out on all devices.",
		kind: 'success'
	}
};

/** The notice for this URL, and the URL without the `notice` parameter. */
export function takeNotice(
	url: URL
): { message: string; kind: 'info' | 'success' | 'error'; clean: URL } | null {
	const key = url.searchParams.get('notice');
	if (!key) return null;
	const notice = Object.hasOwn(NOTICES, key) ? NOTICES[key] : undefined;
	const clean = new URL(url);
	clean.searchParams.delete('notice');
	if (!notice || notice.path !== url.pathname) return null;
	return { message: notice.message, kind: notice.kind, clean };
}
