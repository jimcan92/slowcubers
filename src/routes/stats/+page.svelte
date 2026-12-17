<script lang="ts">
	import Icon from '@lucide/svelte/icons/chart-line';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<ComingSoon
	title="Stats"
	intro="Single, mo3, Ao5, Ao12, Ao50, Ao100, mean, a PB history graph and your full solve list, for each event."
>
	<EmptyState
		icon={Icon}
		title="No stats yet"
		body="Do a few solves on the timer and your averages show up here."
	/>
</ComingSoon>
