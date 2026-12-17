<script lang="ts">
	import { toasts } from '#lib/states/toast.svelte.ts';

	const kindClass = { info: 'alert-info', success: 'alert-success', error: 'alert-error' };
</script>

<div class="toast toast-end toast-bottom z-50">
	{#each toasts.items as t (t.id)}
		<div role="status" class={['alert alert-soft', kindClass[t.kind]]}>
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
