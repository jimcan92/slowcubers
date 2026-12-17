<script lang="ts">
	import Icon from '@lucide/svelte/icons/pencil';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon title="Edit listing" intro="Update the photos, price or details of your listing.">
	<EmptyState icon={Icon} title="Editing opens with listings" body="Store listings open soon." />
</ComingSoon>
