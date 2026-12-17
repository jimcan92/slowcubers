<script lang="ts">
	import Icon from '@lucide/svelte/icons/hand';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Welcome"
	intro="Pick a handle, a display name, your age bracket and where you cube from. This takes under a minute."
>
	<EmptyState
		icon={Icon}
		title="Onboarding opens with accounts"
		body="You will set up your profile here after your first login."
	/>
</ComingSoon>
