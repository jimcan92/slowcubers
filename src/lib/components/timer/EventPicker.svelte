<script lang="ts">
	import { EVENTS, type EventId } from '#lib/timer/events.ts';

	let { value, onchange }: { value: EventId; onchange: (id: EventId) => void } = $props();
</script>

<label class="select min-h-11 w-40 shrink-0">
	<span class="label">Event</span>
	<select class="min-h-11" {value} onchange={(e) => onchange(e.currentTarget.value as EventId)}>
		{#each EVENTS as e (e.id)}
			<option value={e.id}>{e.label}</option>
		{/each}
	</select>
</label>
