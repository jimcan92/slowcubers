<script lang="ts">
	import SmartphoneIcon from '@lucide/svelte/icons/smartphone';
	import { pwa } from '#lib/states/pwa.svelte.ts';
</script>

<!-- Show it only while `pwa.install` is set. -->
<div class="flex items-center justify-between gap-4">
	<span class="shrink-0">Install app</span>
	<button
		type="button"
		class="btn btn-soft btn-sm"
		aria-haspopup="dialog"
		onclick={() => (pwa.dialog = true)}
	>
		<SmartphoneIcon class="size-4" aria-hidden="true" />Install
	</button>
</div>
