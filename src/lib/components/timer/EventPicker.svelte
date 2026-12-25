<script lang="ts">
	import { EVENTS, type EventId } from '#lib/timer/events.ts';

	let { value, onchange }: { value: EventId; onchange: (id: EventId) => void } = $props();
</script>

<select
	class="select w-32 shrink-0 font-semibold max-[340px]:w-28"
	aria-label="Event"
	{value}
	onchange={(e) => onchange(e.currentTarget.value as EventId)}
>
	{#each EVENTS as e (e.id)}
		<option value={e.id}>{e.label}</option>
	{/each}
</select>
