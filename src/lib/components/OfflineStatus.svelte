<script lang="ts">
	import { onMount } from 'svelte';
	import WifiOffIcon from '@lucide/svelte/icons/wifi-off';
	import { toasts } from '#lib/states/toast.svelte.ts';

	const MESSAGE = "You're offline. Your solves are saved and will sync when you're back online.";

	let offline = $state(false);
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

<!-- Only an icon, for the header. A tap says what it means. -->
<span role="status" class="sr-only">{offline ? "You're offline" : ''}</span>
{#if offline}
	<button
		type="button"
		class="btn btn-square btn-sm btn-warning"
		aria-label="Offline"
		title="Offline"
		data-testid="offline-status"
		onclick={explain}
	>
		<WifiOffIcon class="size-4" aria-hidden="true" />
	</button>
{/if}
