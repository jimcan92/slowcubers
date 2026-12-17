<script lang="ts">
	import Icon from '@lucide/svelte/icons/award';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Official WCA rankings"
	intro="Philippine rankings from the WCA results export, with the date of the export on every page."
>
	<EmptyState
		icon={Icon}
		title="No official rankings yet"
		body="Data comes from the World Cube Association results export."
	/>
</ComingSoon>
