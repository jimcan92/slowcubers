<script lang="ts">
	import { updated } from '$app/state';

	let { reload = () => location.reload() }: { reload?: () => void } = $props();

	/** Until the next visit, which has the new version anyway. */
	let later = $state(false);
	let reloading = $state(false);
</script>

<!-- Kit looks for a new version when the user comes back to the app, and every hour. -->
<div role="status">
	{#if updated.current && !later}
		<div class="alert shadow-lg" data-testid="update-notice">
			<span>A new version is ready.</span>
			<div class="flex gap-2">
				<button type="button" class="btn btn-ghost btn-sm" onclick={() => (later = true)}>
					Later
				</button>
				<button
					type="button"
					class="btn btn-sm btn-primary"
					aria-busy={reloading}
					onclick={() => {
						reloading = true;
						reload();
					}}
				>
					{#if reloading}<span class="loading loading-xs loading-spinner" aria-hidden="true"
						></span>{/if}Update
				</button>
			</div>
		</div>
	{/if}
</div>
