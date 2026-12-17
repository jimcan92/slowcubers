<script lang="ts">
	import { onMount } from 'svelte';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import CheckIcon from '@lucide/svelte/icons/check';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import { SYSTEM, THEMES, theme } from '#lib/states/theme.svelte.ts';

	let { placement = 'dropdown-end' }: { placement?: string } = $props();
	let dropdown = $state<HTMLDetailsElement>();
	let trigger = $state<HTMLElement>();

	onMount(() => theme.load());

	function choose(id: string, e: MouseEvent) {
		theme.set(id);
		close(e.detail > 0);
	}

	function close(pointer = false) {
		if (dropdown) dropdown.open = false;
		if (pointer) (document.activeElement as HTMLElement | null)?.blur();
		else trigger?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && dropdown?.open) {
			e.stopPropagation();
			close();
		}
	}
</script>

<svelte:window
	onpointerdown={(e) => {
		if (dropdown?.open && !dropdown.contains(e.target as Node)) dropdown.open = false;
	}}
/>

<details
	bind:this={dropdown}
	class={['dropdown', placement]}
	onfocusout={(e) => {
		if (dropdown && !dropdown.contains(e.relatedTarget as Node | null)) dropdown.open = false;
	}}
>
	<summary
		bind:this={trigger}
		class="btn btn-ghost btn-square min-h-11 min-w-11"
		{onkeydown}
		aria-label="Theme"
		title="Theme"
	>
		<PaletteIcon class="size-5" />
	</summary>
	<ul
		tabindex="-1"
		class="dropdown-content menu max-h-[70dvh] flex-nowrap overflow-y-auto z-20 my-2 w-56 rounded-box bg-base-200 p-2 shadow-lg"
	>
		<li>
			<button
				class={['min-h-11', theme.current === SYSTEM && 'menu-active']}
				aria-current={theme.current === SYSTEM ? 'true' : undefined}
				{onkeydown}
				onclick={(e) => choose(SYSTEM, e)}
			>
				<MonitorIcon class="size-4" />
				<span class="flex-1">System</span>
				{#if theme.current === SYSTEM}<CheckIcon class="size-4" />{/if}
			</button>
		</li>
		{#each THEMES as t (t.id)}
			<li>
				<button
					class={['min-h-11', theme.current === t.id && 'menu-active']}
					aria-current={theme.current === t.id ? 'true' : undefined}
					{onkeydown}
					onclick={(e) => choose(t.id, e)}
				>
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
</details>
