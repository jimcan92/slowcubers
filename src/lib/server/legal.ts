import { env } from './env.ts';

/** DPO contact for the legal pages; `null` until DPO_EMAIL is set. */
export function dpoEmail(): string | null {
	const v = env.DPO_EMAIL?.trim();
	return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}
