<script lang="ts">
	import Icon from '@lucide/svelte/icons/shield';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Moderation"
	intro="Review flagged solves, reports, listings and appeals. Every decision needs a reason and is logged."
>
	<EmptyState icon={Icon} title="Queue is empty" body="Nothing to review." />
</ComingSoon>
