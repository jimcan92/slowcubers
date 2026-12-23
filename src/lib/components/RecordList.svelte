<script lang="ts" module>
	export const RECORD_SCOPE = { world: 'World', asia: 'Asia', ph: 'Philippines' } as const;
	export type RecordVideoChoice = { title: string; youtubeId: string };
</script>

<script lang="ts">
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import PlayIcon from '@lucide/svelte/icons/play';

	type Holder = { wcaId: string; name: string; country: string; personUrl: string };

	let {
		eventId,
		eventName,
		type,
		records,
		onplay
	}: {
		eventId: string;
		eventName: string;
		type: 'single' | 'average';
		records: {
			scope: keyof typeof RECORD_SCOPE;
			result: string;
			holders: Holder[];
			youtubeId: string | null;
		}[];
		onplay: (video: RecordVideoChoice) => void;
	} = $props();
</script>

<ul class="divide-y divide-base-300">
	{#each records as record (record.scope)}
		{@const title = `${eventName} ${type}, ${RECORD_SCOPE[record.scope]} record: ${record.result}`}
		<li
			class="flex min-h-14 items-center gap-3 py-2"
			data-testid="record-{eventId}-{type}-{record.scope}"
		>
			<div class="w-22 shrink-0 text-sm text-base-content/70">
				{RECORD_SCOPE[record.scope]}
			</div>
			<div class="min-w-0 flex-1">
				<div class="font-mono font-semibold">{record.result}</div>
				{#each record.holders as holder (holder.wcaId)}
					<div class="text-sm">
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- WCA site -->
						<a class="link" href={holder.personUrl} target="_blank" rel="noopener noreferrer">
							{holder.name}<ExternalLinkIcon class="ml-1 inline size-3" aria-hidden="true" />
						</a>
						{#if record.scope !== 'ph'}
							<span class="text-base-content/70">{holder.country}</span>
						{/if}
					</div>
				{:else}
					<div class="text-sm text-base-content/70">Name follows after the next WCA export</div>
				{/each}
			</div>
			{#if record.youtubeId}
				{@const youtubeId = record.youtubeId}
				<button
					type="button"
					class="btn btn-circle btn-primary"
					aria-label="Play video: {title}"
					onclick={() => onplay({ title, youtubeId })}
				>
					<PlayIcon class="size-5" aria-hidden="true" />
				</button>
			{/if}
		</li>
	{/each}
</ul>
