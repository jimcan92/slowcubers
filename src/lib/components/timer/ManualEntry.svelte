<script lang="ts">
	let {
		disabled = false,
		onsubmit
	}: { disabled?: boolean; onsubmit: (moves: number | null) => void } = $props();

	let moves = $state<number | null>(null);
	let error = $state('');

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (moves === null || !Number.isInteger(moves) || moves < 1 || moves > 80) {
			error = 'Enter a whole number of moves from 1 to 80.';
			return;
		}
		error = '';
		onsubmit(moves);
		moves = null;
	}
</script>

<form
	class="flex flex-col items-center gap-3 rounded-box border border-base-300 bg-base-200 p-6"
	onsubmit={submit}
	novalidate
>
	<p class="text-center text-sm text-base-content/70">
		Fewest moves is not timed here. Solve on paper, then enter your move count.
	</p>
	<div class="flex flex-wrap items-end justify-center gap-2">
		<label class="floating-label">
			<span>Moves</span>
			<input
				class={['input w-32 font-mono text-2xl', error && 'input-error']}
				type="number"
				inputmode="numeric"
				min="1"
				max="80"
				placeholder="Moves"
				bind:value={moves}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? 'fm-error' : undefined}
			/>
		</label>
		<button class="btn btn-primary" type="submit" {disabled}>Save result</button>
		<button class="btn btn-ghost" type="button" {disabled} onclick={() => onsubmit(null)}>
			DNF
		</button>
	</div>
	{#if error}
		<p id="fm-error" class="text-sm text-error">{error}</p>
	{/if}
</form>
