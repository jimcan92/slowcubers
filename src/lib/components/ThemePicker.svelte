<script lang="ts">
	import { onMount } from 'svelte';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import CheckIcon from '@lucide/svelte/icons/check';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import { SYSTEM, THEMES, theme } from '#lib/states/theme.svelte.ts';

	let { placement = 'dropdown-end' }: { placement?: string } = $props();

	onMount(() => theme.load());

	function choose(id: string) {
		theme.set(id);
		(document.activeElement as HTMLElement | null)?.blur();
	}
</script>

<div class={['dropdown', placement]}>
	<div tabindex="0" role="button" class="btn btn-ghost btn-square" aria-label="Theme" title="Theme">
		<PaletteIcon class="size-5" />
	</div>
	<ul
		tabindex="-1"
		class="dropdown-content menu z-20 my-2 w-56 rounded-box bg-base-200 p-2 shadow-lg"
	>
		<li>
			<button onclick={() => choose(SYSTEM)}>
				<MonitorIcon class="size-4" />
				<span class="flex-1">System</span>
				{#if theme.current === SYSTEM}<CheckIcon class="size-4" />{/if}
			</button>
		</li>
		{#each THEMES as t (t.id)}
			<li>
				<button onclick={() => choose(t.id)}>
					<span
						data-theme={t.id}
						class="grid shrink-0 grid-cols-2 gap-0.5 rounded-sm bg-base-100 p-1 shadow-sm"
						aria-hidden="true"
					>
						<span class="size-2 rounded-full bg-primary"></span>
						<span class="size-2 rounded-full bg-secondary"></span>
						<span class="size-2 rounded-full bg-accent"></span>
						<span class="size-2 rounded-full bg-neutral"></span>
					</span>
					<span class="flex-1">{t.label}</span>
					{#if theme.current === t.id}<CheckIcon class="size-4" />{/if}
				</button>
			</li>
		{/each}
	</ul>
</div>
