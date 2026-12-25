import { resolve } from '$app/paths';

export type PageBar = {
	title: string;
	/** Where Back goes when the page was opened directly. Tab pages have none, and no Back. */
	parent?: string;
	/** A longer one, which the page shows on phones too: the title in the header is no heading then. */
	heading?: string;
};

type Person = { handle: string; displayName: string };
type Shown = { route: { id: string | null }; data: App.PageData; error?: unknown };

const MORE = resolve('/more');
const RANKS = resolve('/leaderboards/official');
const TIMER = resolve('/');

const PAGES: Record<string, PageBar> = {
	'/stats': { title: 'Stats' },
	'/algs': { title: 'Algorithms' },
	'/practice': { title: 'Practice', parent: resolve('/algs') },
	'/more': { title: 'More' },
	'/cube': { title: '3D cube', parent: MORE },
	'/leaderboards/official': { title: 'Official WCA rankings', parent: MORE },
	'/leaderboards/records': { title: 'WCA records', parent: MORE },
	'/leaderboards/friends': { title: 'Friends ranking', parent: MORE },
	'/login': { title: 'Log in', parent: MORE },
	'/friends': { title: 'Friends', parent: MORE },
	'/me/profile': { title: 'Edit profile', parent: MORE },
	'/me/wca': { title: 'WCA ID', parent: MORE },
	'/me/privacy': { title: 'Privacy settings', parent: MORE },
	'/me/theme': { title: 'Theme', parent: MORE },
	'/me/login': { title: 'Login', parent: MORE },
	'/me/data': { title: 'Your data', parent: MORE },
	'/admin': { title: 'App usage', parent: MORE },
	'/friends/add/[code]': { title: 'Add a friend', parent: resolve('/friends') },
	'/privacy': { title: 'Privacy notice', parent: TIMER },
	'/privacy/kids': {
		title: 'Kids privacy',
		heading: 'Privacy for cubers aged 13 to 17',
		parent: resolve('/privacy')
	},
	'/terms': { title: 'Terms of use', parent: TIMER },
	'/store-rules': { title: 'Store rules', parent: TIMER },
	'/data-deletion': { title: 'Data deletion', parent: TIMER }
};

const person = (p: Person, parent: string): PageBar => ({
	title: `@${p.handle}`,
	heading: p.displayName,
	parent
});

/**
 * The title of a page, for the phone header and for the page's own heading (PageTitle.svelte).
 * From the route and its data, as the layout is rendered before the page. Undefined: the header
 * keeps the brand and the page has its own heading.
 */
export function pageBar({ route, data, error }: Shown): PageBar | undefined {
	if (error || !route.id) return;
	const { friend, profile } = data as {
		friend?: Person;
		profile?: Person | null;
	};
	if (route.id === '/friends/[handle]' && friend) {
		return person(friend, resolve('/friends'));
	}
	if (route.id === '/u/[handle]' && profile) {
		return person(profile, RANKS);
	}
	return PAGES[route.id];
}

/** The pages of this visit up to the one shown, so Back never leaves the app. */
export class Trail {
	#hrefs: string[] = [];
	#replacing = false;

	/** The next page takes the place of the one shown. */
	replace() {
		this.#replacing = true;
	}

	/** After every navigation. `delta`: how far the browser went through its history. */
	visit(href: string, delta = 0) {
		const at = this.#hrefs.length - 1;
		if (delta < 0) this.#hrefs.length = Math.max(0, at + delta);
		// Kit adds no history entry for a link to the page shown.
		else if (!delta && (this.#replacing || this.#hrefs[at] === href)) this.#hrefs.pop();
		this.#hrefs.push(href);
		this.#replacing = false;
	}

	/** Entries back to the last other page, past filters of the page shown; 0 when it came first. */
	get steps(): number {
		const path = (href: string) => new URL(href).pathname;
		const shown = this.#hrefs.length - 1;
		const at = this.#hrefs.findLastIndex((h) => path(h) !== path(this.#hrefs[shown]));
		return at < 0 ? 0 : shown - at;
	}
}

/** Of this visit. Only the browser fills it (+layout.svelte); a page that replaces its own entry says so. */
export const trail = new Trail();

/**
 * For a click on a link back, with `data-sveltekit-replacestate`: to the page before this one in the
 * app. Without one the link itself goes to the parent, in place of this page.
 */
export function goBack(e: MouseEvent) {
	if (e.ctrlKey || e.metaKey || e.shiftKey) return;
	if (!trail.steps) return trail.replace();
	e.preventDefault();
	history.go(-trail.steps);
}
