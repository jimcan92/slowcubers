<script lang="ts">
	import Icon from '@lucide/svelte/icons/package';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Listing"
	intro="Listing details, safety tips and a Messenger link to the seller."
>
	<EmptyState icon={Icon} title="Listing not available yet" body="Store listings open soon." />
</ComingSoon>
