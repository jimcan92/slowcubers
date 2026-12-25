import type { StoredSession, StoredSolve } from '#lib/timer/db.ts';
import { timer, UNDO_MS, type Undo } from './timer.svelte.ts';
import { toasts } from './toast.svelte.ts';

export async function deleteSolve(clientId: string) {
	await timer.remove(clientId);
	toasts.show('Solve deleted', {
		action: { label: 'Undo', run: () => timer.restore(clientId) },
		ms: 6000
	});
}

async function withUndo(change: Promise<Undo>, done: string) {
	try {
		const undo = await change;
		const run = () => void undo().catch(() => failed());
		toasts.show(done, { action: { label: 'Undo', run }, ms: UNDO_MS });
	} catch {
		failed();
	}
}

const failed = () =>
	toasts.show('Could not change the saved solves. Try again.', { kind: 'error' });

export const clearSession = (s: StoredSession) =>
	withUndo(timer.clearSession(s.id), `${s.name} cleared`);

export const deleteSession = (s: StoredSession) =>
	withUndo(timer.deleteSession(s.id), `${s.name} deleted`);

export const mergeSession = (s: StoredSession, into: StoredSession) =>
	withUndo(timer.mergeSession(s.id, into.id), `${s.name} merged into ${into.name}`);

export const moveSolve = (solve: StoredSolve, to: StoredSession) =>
	withUndo(timer.moveSolve(solve, to.id), `Solve moved to ${to.name}`);

export async function copyText(text: string, done = 'Copied. Paste it anywhere.') {
	try {
		await navigator.clipboard.writeText(text);
		toasts.show(done, { kind: 'success' });
	} catch {
		toasts.show('This browser did not allow copying.', { kind: 'error' });
	}
}
