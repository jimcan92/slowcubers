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
