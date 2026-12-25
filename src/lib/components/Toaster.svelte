<script lang="ts">
	import UpdateNotice from '#lib/components/UpdateNotice.svelte';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';

	/** `bare`: the page has no tabs at the bottom to stay clear of. */
	let { bare = false }: { bare?: boolean } = $props();

	/** Plain messages have the colours of the page, as UpdateNotice does. */
	const kindClass = { info: '', success: 'alert-success', error: 'alert-error' };
</script>

<!-- The two-hand timer turns this box with the page (see app.css). -->
<div class="toaster">
	<div
		class={[
			'toast toast-center toast-bottom z-50',
			bare ? 'bottom-2' : 'lg:toast-end max-lg:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]',
			// Nothing but the time shows during a solve.
			ui.focus && 'invisible'
		]}
	>
		<UpdateNotice />
		{#each toasts.items as t (t.id)}
			<div role="status" class={['alert shadow-lg', kindClass[t.kind]]}>
				<span>{t.message}</span>
				{#if t.action}
					<button
						class="btn btn-sm btn-ghost"
						onclick={() => {
							t.action?.run();
							toasts.dismiss(t.id);
						}}
					>
						{t.action.label}
					</button>
				{/if}
			</div>
		{/each}
	</div>
</div>
