<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import PaletteIcon from '@lucide/svelte/icons/palette';
	import CheckIcon from '@lucide/svelte/icons/check';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import { SYSTEM, THEMES, theme } from '#lib/states/theme.svelte.ts';

	let {
		placement = 'dropdown-end',
		button = 'btn btn-ghost btn-square',
		children
	}: {
		placement?: string;
		button?: ClassValue;
		/** What the button shows. Only an icon without it, for the header. */
		children?: Snippet;
	} = $props();
	let dropdown = $state<HTMLDetailsElement>();
	let trigger = $state<HTMLElement>();
	let menu = $state<HTMLElement>();

	onMount(() => theme.load());

	function choose(id: string, e: MouseEvent) {
		theme.set(id);
		// After a tap the focus goes to nothing: Space belongs to the timer.
		if (e.detail > 0) (document.activeElement as HTMLElement | null)?.blur();
		close();
	}

	function close() {
		if (!dropdown?.open) return;
		const focused = dropdown.contains(document.activeElement);
		dropdown.open = false;
		if (focused) trigger?.focus();
	}

	/** Scrolls the menu, not the page, to the chosen theme when that is not among the first ones. */
	function showChosen() {
		const row = menu?.querySelector('[aria-current]')?.closest('li');
		if (!menu || !row || !dropdown?.open) return;
		const below = row.offsetTop + row.offsetHeight > menu.clientHeight;
		menu.scrollTop = below ? row.offsetTop - 2 * row.offsetHeight : 0;
	}
</script>

<svelte:window
	onkeydown={(e) => e.key === 'Escape' && close()}
	onpointerdown={(e) => {
		if (dropdown?.open && !dropdown.contains(e.target as Node)) dropdown.open = false;
	}}
/>

<details
	bind:this={dropdown}
	class={['dropdown', placement]}
	ontoggle={showChosen}
	onfocusout={(e) => {
		// To nothing: a tap. Closing here would make the click on the trigger open the menu again.
		const to = e.relatedTarget as Node | null;
		if (to && dropdown && !dropdown.contains(to)) dropdown.open = false;
	}}
>
	<summary
		bind:this={trigger}
		class={button}
		aria-label="Theme"
		title={children ? undefined : 'Theme'}
	>
		{#if children}{@render children()}{:else}<PaletteIcon class="size-5" />{/if}
	</summary>
	<!-- As high as five themes and a part of the sixth, to show that it scrolls. In the sidebar it would
	     get the line of a submenu. -->
	<ul
		bind:this={menu}
		tabindex="-1"
		class="dropdown-content menu z-40 before:hidden my-2 max-h-[min(13.5rem,70dvh)] w-56 flex-nowrap overflow-y-auto overscroll-contain border border-base-300 rounded-box bg-base-200 p-2 shadow-lg"
	>
		<li>
			<button
				class={[theme.current === SYSTEM && 'menu-active']}
				aria-current={theme.current === SYSTEM ? 'true' : undefined}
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
					class={[theme.current === t.id && 'menu-active']}
					aria-current={theme.current === t.id ? 'true' : undefined}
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
