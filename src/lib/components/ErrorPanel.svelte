<script lang="ts">
	import { resolve } from '$app/paths';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';

	let {
		status,
		message,
		hint,
		errorId,
		onretry = () => location.reload()
	}: {
		status?: number;
		message: string;
		hint?: string;
		errorId?: string;
		onretry?: () => void;
	} = $props();

	const defaultHint = $derived(
		status === 404
			? 'Check the address, or go back to the timer.'
			: 'Try again in a moment. If it keeps happening, report it with the error ID below.'
	);
</script>

<section class="flex flex-col items-center gap-3 py-12 text-center" role="alert">
	<div class="grid size-12 place-items-center rounded-full bg-error/15 text-error">
		<CircleAlertIcon class="size-6" aria-hidden="true" />
	</div>
	{#if status}<p class="font-mono text-4xl font-bold">{status}</p>{/if}
	<h1 class="text-xl font-semibold">{message}</h1>
	<p class="max-w-prose text-base-content/70">{hint ?? defaultHint}</p>
	<div class="flex flex-wrap justify-center gap-2">
		<!-- Again would give the same 404. -->
		{#if status !== 404}
			<button type="button" class="btn btn-primary" onclick={onretry}>
				<RotateCwIcon class="size-4" aria-hidden="true" /> Try again
			</button>
		{/if}
		<a href={resolve('/')} class={['btn', status === 404 ? 'btn-primary' : 'btn-ghost']}>
			Go to the timer
		</a>
	</div>
	{#if errorId}
		<p class="text-sm text-base-content/70">
			Error ID: <code class="font-mono select-all">{errorId}</code>
		</p>
	{/if}
</section>
