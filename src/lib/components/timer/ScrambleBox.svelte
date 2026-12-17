<script lang="ts">
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import XIcon from '@lucide/svelte/icons/x';

	let { scramble, loading, onnext }: { scramble: string; loading: boolean; onnext: () => void } =
		$props();

	let dialog = $state<HTMLDialogElement>();
</script>

<div class="card card-border bg-base-100">
	<div class="card-body flex-row items-start gap-2 p-3">
		{#if scramble}
			<button
				type="button"
				class="btn btn-ghost h-auto min-h-14 min-w-0 flex-1 justify-start text-left font-mono text-lg leading-relaxed break-words whitespace-normal sm:text-xl"
				aria-label="Scramble: {scramble}. Show larger"
				data-testid="scramble"
				onclick={() => dialog?.showModal()}
			>
				{scramble}
			</button>
		{:else}
			<p
				class="min-h-14 flex-1 font-mono text-lg text-base-content/70"
				data-testid="scramble-loading"
			>
				{loading ? 'Generating scramble…' : 'No scramble'}
			</p>
		{/if}
		<button
			type="button"
			class="btn btn-square btn-ghost min-h-11 min-w-11"
			aria-label="New scramble"
			onclick={onnext}
			disabled={loading}
		>
			<RefreshCwIcon class={['size-5', loading && 'motion-safe:animate-spin']} />
		</button>
	</div>
</div>

<dialog bind:this={dialog} class="modal" aria-label="Scramble">
	<div class="modal-box max-w-3xl">
		<form method="dialog" class="flex justify-end">
			<button class="btn btn-square btn-ghost min-h-11 min-w-11" aria-label="Close">
				<XIcon class="size-5" />
			</button>
		</form>
		<p class="font-mono text-3xl leading-relaxed break-words sm:text-4xl">{scramble}</p>
	</div>
	<form method="dialog" class="modal-backdrop"><button tabindex="-1">close</button></form>
</dialog>
