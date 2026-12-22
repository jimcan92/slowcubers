<script lang="ts">
	import SmartphoneIcon from '@lucide/svelte/icons/smartphone';
	import { pwa } from '#lib/states/pwa.svelte.ts';
</script>

<!-- Show it only while `pwa.install` is set. -->
<div class="flex items-center justify-between gap-4">
	<span class="shrink-0">Install app</span>
	{#if pwa.install === 'prompt'}
		<button type="button" class="btn btn-soft btn-sm" onclick={() => pwa.prompt()}>
			<SmartphoneIcon class="size-4" aria-hidden="true" />Install
		</button>
	{:else}
		<span class="text-right text-sm text-base-content/70">
			{pwa.install === 'ios'
				? 'Tap Share, then Add to Home Screen.'
				: 'Open this page in Chrome or Safari to install it.'}
		</span>
	{/if}
</div>
