import type { StoredSession, StoredSolve } from '#lib/timer/db.ts';
import { exportName } from '#lib/timer/export.ts';
import { formatSolve } from '#lib/timer/stats.ts';
import { timer, UNDO_MS, type Undo } from './timer.svelte.ts';
import { toasts } from './toast.svelte.ts';
import { ui } from './ui.svelte.ts';

/** Asks first, in DeleteSolveDialog. `before` runs once the answer is yes. */
export function askDeleteSolve(solve: StoredSolve, before?: () => void) {
	ui.deleting = {
		open: true,
		text: `${formatSolve(solve.eventId, solve)} will be removed from its session.`,
		run: () => {
			before?.();
			void deleteSolve(solve.clientId);
		}
	};
}

async function deleteSolve(clientId: string) {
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

function download(name: string, text: string) {
	const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	// Not at once: Safari reads the file after the click.
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function exportSolves() {
	try {
		const { text, count } = await timer.exportFile();
		if (!count) {
			toasts.show('There are no solves to export yet.');
			return;
		}
		download(exportName(), text);
		toasts.show(`Exported ${count.toLocaleString()} ${count === 1 ? 'solve' : 'solves'}.`, {
			kind: 'success'
		});
	} catch {
		toasts.show('The solves could not be read. Nothing was exported.', { kind: 'error' });
	}
}
