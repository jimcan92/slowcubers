import type { SubmitFunction } from '$app/forms';

/**
 * One action at a time for a group of buttons: `current` names the running one, and further clicks
 * do nothing until it ends. Create it while a component initialises.
 */
export class Busy {
	current = $state<string | null>(null);

	constructor() {
		// Back from another site: the browser may show this page again exactly as it was left.
		$effect(() => {
			const onpageshow = (e: PageTransitionEvent) => {
				if (e.persisted) this.current = null;
			};
			window.addEventListener('pageshow', onpageshow);
			return () => window.removeEventListener('pageshow', onpageshow);
		});
	}

	/** An action that answers `true` has sent the browser to another page: stay busy until it leaves. */
	async run(key: string, action: () => Promise<boolean | void>): Promise<void> {
		if (this.current !== null) return;
		this.current = key;
		let leaving: boolean | void = false;
		try {
			leaving = await action();
		} finally {
			if (!leaving) this.current = null;
		}
	}

	/** For `use:enhance`. */
	submit =
		(
			key: string,
			{
				reset = false,
				onsuccess
			}: { reset?: boolean; onsuccess?: (formData: FormData) => void } = {}
		): SubmitFunction =>
		({ cancel, formData }) => {
			if (this.current !== null) return cancel();
			this.current = key;
			return async ({ result, update }) => {
				try {
					if (result.type === 'success') onsuccess?.(formData);
					await update({ reset });
				} finally {
					this.current = null;
				}
			};
		};
}
