import { z } from 'zod';
import { containsBlockedWord, isReservedHandle } from '../moderation/wordlist.ts';

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

/** Handle: 3–20 of a–z, 0–9, `_`; stored lowercase; no blocked or reserved words. */
export const handleSchema = z
	.string()
	.trim()
	.toLowerCase()
	.regex(HANDLE_RE, 'Use 3 to 20 letters, numbers or underscores.')
	.refine((h) => !isReservedHandle(h), 'That handle is reserved.')
	.refine((h) => !containsBlockedWord(h), 'Pick a different handle.');

export const displayNameSchema = z
	.string()
	.trim()
	.transform((s) => s.replace(/\s+/g, ' '))
	.pipe(
		z
			.string()
			.min(2, 'Use at least 2 characters.')
			.max(40, 'Use at most 40 characters.')
			.refine((s) => !/[<>\p{Cc}]/u.test(s), 'Remove special characters.')
			.refine((s) => !containsBlockedWord(s), 'Pick a different display name.')
	);
