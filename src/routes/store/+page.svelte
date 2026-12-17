<script lang="ts">
	import StoreIcon from '@lucide/svelte/icons/store';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Cube stores"
	intro="A directory of shops selling cubes, lube and accessories, starting with stores in the Philippines. SlowCubers only lists stores: you contact and buy from each shop directly."
>
	<EmptyState
		icon={StoreIcon}
		title="Store listings are on the way"
		body="Run a cube shop? Listing requests open soon."
	/>
</ComingSoon>
