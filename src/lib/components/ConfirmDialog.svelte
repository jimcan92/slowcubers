<script lang="ts">
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

	let {
		open = $bindable(false),
		title,
		message,
		confirmLabel = 'Confirm',
		onconfirm
	}: {
		open?: boolean;
		title: string;
		message: string;
		confirmLabel?: string;
		onconfirm: () => void;
	} = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (open && !dialog?.open) dialog?.showModal();
		if (!open && dialog?.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class="modal"
	aria-labelledby="{id}-title"
	onclose={() => (open = false)}
>
	<div class="modal-box">
		<div class="flex gap-4">
			<div class="grid size-10 shrink-0 place-items-center rounded-full bg-error/15 text-error">
				<TriangleAlertIcon class="size-5" />
			</div>
			<div>
				<h3 id="{id}-title" class="text-lg font-bold">{title}</h3>
				<p class="mt-1 text-base-content/70">{message}</p>
			</div>
		</div>
		<div class="modal-action">
			<button class="btn" onclick={() => (open = false)}>Cancel</button>
			<button
				class="btn btn-error"
				onclick={() => {
					onconfirm();
					open = false;
				}}
			>
				{confirmLabel}
			</button>
		</div>
	</div>
	<form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
