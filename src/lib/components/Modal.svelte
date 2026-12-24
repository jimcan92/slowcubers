<script lang="ts">
	import type { Snippet } from 'svelte';
	import XIcon from '@lucide/svelte/icons/x';

	let {
		open = $bindable(false),
		title,
		wide = false,
		children,
		actions
	}: {
		open?: boolean;
		title: string;
		wide?: boolean;
		children: Snippet;
		actions?: Snippet;
	} = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement>();

	/** The content scrolls and has nothing to focus in it: then the keyboard must reach it itself. */
	let focusScroller = $state(false);
	const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, [tabindex]';

	function watchScroll(scroller: HTMLElement) {
		const check = () =>
			(focusScroller =
				scroller.scrollHeight > scroller.clientHeight && !scroller.querySelector(FOCUSABLE));
		const sizes = new ResizeObserver(check);
		sizes.observe(scroller);
		// What is inside may grow while the scroller keeps its height.
		sizes.observe(scroller.firstElementChild!);
		check();
		return () => sizes.disconnect();
	}

	$effect(() => {
		if (open && !dialog?.open) dialog?.showModal();
		if (!open && dialog?.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class="modal modal-bottom sm:modal-middle"
	aria-labelledby="{id}-title"
	onclose={() => (open = false)}
>
	{#if open}
		<div
			class={[
				'modal-box flex max-h-[88dvh] flex-col gap-4 p-0 max-sm:pb-[env(safe-area-inset-bottom)]',
				// A phone on its side: more room for the content.
				'[@media(max-height:500px)]:gap-2',
				wide && 'sm:max-w-2xl'
			]}
		>
			<div class="flex items-center justify-between gap-2 px-5 pt-4">
				<h2 id="{id}-title" class="text-lg font-bold">{title}</h2>
				<button
					type="button"
					class="btn btn-square btn-ghost btn-sm"
					aria-label="Close"
					onclick={() => (open = false)}
				>
					<XIcon class="size-5" />
				</button>
			</div>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="min-h-0 flex-1 overflow-y-auto px-5 pb-5 -outline-offset-2"
				tabindex={focusScroller ? 0 : undefined}
				role={focusScroller ? 'group' : undefined}
				aria-labelledby={focusScroller ? `${id}-title` : undefined}
				{@attach watchScroll}
			>
				<div>{@render children()}</div>
			</div>
			{#if actions}
				<div
					class="flex flex-wrap justify-end gap-2 border-t border-base-300 px-5 py-3 [@media(max-height:500px)]:py-2"
				>
					{@render actions()}
				</div>
			{/if}
		</div>
	{/if}
	<form method="dialog" class="modal-backdrop"><button tabindex="-1">close</button></form>
</dialog>
