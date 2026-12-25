<script lang="ts">
	import { onMount } from 'svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { ui } from '#lib/states/ui.svelte.ts';

	// Leaving the page closes it: it must not open again on the next one.
	onMount(() => () => (ui.deleting.open = false));
</script>

<!-- Goes after the other dialogs of a page: it opens on top of them. -->
<ConfirmDialog
	bind:open={ui.deleting.open}
	title="Delete this solve?"
	message={ui.deleting.text}
	confirmLabel="Delete solve"
	onconfirm={() => ui.deleting.run()}
/>
