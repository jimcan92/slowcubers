<script lang="ts">
	import { onMount } from 'svelte';
	import WifiOffIcon from '@lucide/svelte/icons/wifi-off';

	let offline = $state(false);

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
</script>

<div role="status" aria-live="polite">
	{#if offline}
		<div class="alert rounded-none alert-warning" data-testid="offline-banner">
			<WifiOffIcon class="size-5" aria-hidden="true" />
			<span>You're offline. Your solves are saved and will sync when you're back online.</span>
		</div>
	{/if}
</div>
