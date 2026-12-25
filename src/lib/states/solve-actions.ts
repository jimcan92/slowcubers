import { exportName } from '#lib/timer/export.ts';
import { timer } from './timer.svelte.ts';
import { toasts } from './toast.svelte.ts';

export async function deleteSolve(clientId: string) {
	await timer.remove(clientId);
	toasts.show('Solve deleted', {
		action: { label: 'Undo', run: () => timer.restore(clientId) },
		ms: 6000
	});
}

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
