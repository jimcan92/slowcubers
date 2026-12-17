/**
 * Small blocklist for handles and display names. Matched after normalising leetspeak and
 * removing separators, so keep entries at 4+ letters to avoid false positives.
 */
export const BLOCKED_WORDS = [
	'fuck',
	'shit',
	'bitch',
	'cunt',
	'pussy',
	'porn',
	'nigg',
	'fagg',
	'whore',
	'slut',
	'nazi',
	'hitler',
	'putang',
	'gago',
	'bobo',
	'pakyu',
	'yawa',
	'piste',
	'buang',
	'kantot',
	'jakol',
	'libog'
] as const;

/** Handles that look official or collide with routes. Exact match after normalising. */
export const RESERVED_HANDLES = [
	'admin',
	'administrator',
	'mod',
	'moderator',
	'root',
	'support',
	'help',
	'staff',
	'official',
	'slowcubers',
	'slowcuber',
	'wca',
	'api',
	'me',
	'login',
	'logout',
	'welcome',
	'settings',
	'privacy',
	'terms',
	'store',
	'null',
	'undefined',
	'system'
] as const;

const LEET: Record<string, string> = {
	'0': 'o',
	'1': 'i',
	'3': 'e',
	'4': 'a',
	'5': 's',
	'7': 't',
	'8': 'b',
	'@': 'a',
	$: 's'
};

export function normalizeForWordlist(text: string): string {
	return text
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[0134578@$]/g, (c) => LEET[c] ?? c)
		.replace(/[^a-z]/g, '');
}

/** True when the text contains a blocked word. */
export function containsBlockedWord(text: string): boolean {
	const flat = normalizeForWordlist(text);
	return BLOCKED_WORDS.some((w) => flat.includes(w));
}

export function isReservedHandle(handle: string): boolean {
	const flat = normalizeForWordlist(handle);
	return (RESERVED_HANDLES as readonly string[]).includes(flat);
}
