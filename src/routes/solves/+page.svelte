<script lang="ts">
	import { onMount } from 'svelte';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EventPicker from '#lib/components/timer/EventPicker.svelte';
	import SessionPanel from '#lib/components/timer/SessionPanel.svelte';
	import TimerDialogs from '#lib/components/timer/TimerDialogs.svelte';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';

	onMount(() => {
		timer.init().catch(() => toasts.show('Could not open saved solves.', { kind: 'error' }));
	});
</script>

<svelte:head><title>Solves · SlowCubers</title></svelte:head>

<div class="mx-auto flex max-w-xl flex-col gap-4">
	<div class="flex items-center gap-2">
		<h1 class="mr-auto text-2xl font-bold">Solves</h1>
		<button type="button" class="btn btn-ghost" onclick={() => (ui.dialog = 'import')}>
			<DownloadIcon class="size-4" aria-hidden="true" />Import
		</button>
		<EventPicker value={timer.eventId} onchange={(id) => timer.selectEvent(id)} />
	</div>
	{#if timer.loaded}
		<SessionPanel />
	{:else}
		<Skeleton rows={4} label="Loading solves" />
	{/if}
</div>

<TimerDialogs />
