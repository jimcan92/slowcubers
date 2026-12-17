<script lang="ts">
	import Icon from '@lucide/svelte/icons/wrench';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Admin"
	intro="Users, roles, bans, schools, places, job status and the audit log."
>
	<EmptyState
		icon={Icon}
		title="Admin tools are on the way"
		body="Admin pages open in a later phase."
	/>
</ComingSoon>
