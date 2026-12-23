<script lang="ts">
	import UpdateNotice from '#lib/components/UpdateNotice.svelte';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { ui } from '#lib/states/ui.svelte.ts';

	const kindClass = { info: 'alert-info', success: 'alert-success', error: 'alert-error' };
</script>

<div
	class={[
		'toast toast-end toast-bottom z-50 max-w-full max-lg:right-[max(1rem,env(safe-area-inset-right))] max-lg:bottom-[calc(4rem+env(safe-area-inset-bottom))]',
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
