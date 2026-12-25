<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import WifiOffIcon from '@lucide/svelte/icons/wifi-off';
	import { toasts } from '#lib/states/toast.svelte.ts';

	const MESSAGE = "You're offline. Your solves are saved and will sync when you're back online.";

	let {
		offline = $bindable(false),
		button = 'btn btn-square btn-sm btn-warning',
		children
	}: {
		/** Only to read. */
		offline?: boolean;
		button?: ClassValue;
		/** What the button shows. Only an icon without it, for the header. */
		children?: Snippet;
	} = $props();

	let shown: number | undefined;

	onMount(() => {
		offline = !navigator.onLine;
		const update = () => (offline = !navigator.onLine);
		window.addEventListener('online', update);
		window.addEventListener('offline', update);
		return () => {
			window.removeEventListener('online', update);
			window.removeEventListener('offline', update);
		};
	});

	function explain() {
		// Tapped again: one message, not a pile.
		if (shown !== undefined) toasts.dismiss(shown);
		shown = toasts.show(MESSAGE);
	}
</script>

<!-- A tap says what it means. -->
<span role="status" class="sr-only">{offline ? "You're offline" : ''}</span>
{#if offline}
	<button
		type="button"
		class={button}
		aria-label="Offline"
		title={children ? undefined : 'Offline'}
		data-testid="offline-status"
		onclick={explain}
	>
		{#if children}{@render children()}{:else}<WifiOffIcon class="size-4" aria-hidden="true" />{/if}
	</button>
{/if}
