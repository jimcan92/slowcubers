<script lang="ts">
	import StoreIcon from '@lucide/svelte/icons/store';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
</script>

<ComingSoon
	title="Cube stores"
	intro="A directory of shops selling cubes, lube and accessories, starting with stores in the Philippines. SlowCubers only lists stores: you contact and buy from each shop directly."
>
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><StoreIcon /></Empty.Media>
			<Empty.Title>Store listings are on the way</Empty.Title>
			<Empty.Description>Run a cube shop? Listing requests open soon.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
</ComingSoon>
