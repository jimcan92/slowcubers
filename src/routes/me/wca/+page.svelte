<script lang="ts">
	import Icon from '@lucide/svelte/icons/id-card';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="WCA ID"
	intro="Claim your WCA ID by logging in to your WCA account, so your official results show next to your practice times."
>
	<EmptyState
		icon={Icon}
		title="WCA claim is on the way"
		body="Linking uses your WCA account, so only you can claim your ID."
	/>
</ComingSoon>
