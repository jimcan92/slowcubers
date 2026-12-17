<script lang="ts">
	import Icon from '@lucide/svelte/icons/user';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { page } from '$app/state';
</script>

<ComingSoon
	title={`@${page.params.handle}`}
	intro="Personal bests, WCA badge, ranks and store listings."
>
	<EmptyState
		icon={Icon}
		title="Profiles are on the way"
		body="Public profiles open once accounts are live."
	/>
</ComingSoon>
