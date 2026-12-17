<script lang="ts">
	import Icon from '@lucide/svelte/icons/plus';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="New listing"
	intro="List a cube or accessory for sale. Sellers must be 18 or older."
>
	<EmptyState
		icon={Icon}
		title="Listings open soon"
		body="You will add 1 to 4 real photos and a price in PHP."
	/>
</ComingSoon>
