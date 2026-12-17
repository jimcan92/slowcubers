<script lang="ts">
	import Icon from '@lucide/svelte/icons/list';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="My listings"
	intro="Your listings and transactions: mark sold, renew, and confirm sales for ratings."
>
	<EmptyState icon={Icon} title="No listings yet" body="Your listings will show here." />
</ComingSoon>
