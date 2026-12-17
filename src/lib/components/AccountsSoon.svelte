<script lang="ts">
	import { resolve } from '$app/paths';
	import InfoIcon from '@lucide/svelte/icons/info';
</script>

<div role="status" class="alert">
	<InfoIcon class="size-5 text-info" aria-hidden="true" />
	<span>Accounts are coming soon. The timer works without an account.</span>
	<a href={resolve('/')} class="btn btn-sm btn-primary">Open the timer</a>
</div>
