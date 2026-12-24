export interface Toast {
	id: number;
	message: string;
	kind: 'info' | 'success' | 'error';
	action?: { label: string; run: () => void };
}

let next = 0;

class Toasts {
	items = $state<Toast[]>([]);

	show(
		message: string,
		opts: { kind?: Toast['kind']; action?: Toast['action']; ms?: number } = {}
	) {
		const id = ++next;
		this.items.push({ id, message, kind: opts.kind ?? 'info', action: opts.action });
		setTimeout(() => this.dismiss(id), opts.ms ?? 4000);
		return id;
	}

	dismiss(id: number) {
		this.items = this.items.filter((t) => t.id !== id);
	}
}

export const toasts = new Toasts();
