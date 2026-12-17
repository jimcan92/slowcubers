<script lang="ts">
	import Icon from '@lucide/svelte/icons/settings';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Settings"
	intro="Your profile, privacy, linked Google and Facebook accounts, and theme."
>
	<EmptyState
		icon={Icon}
		title="Settings are on the way"
		body="Profile and privacy settings open in the next update."
	/>
</ComingSoon>
