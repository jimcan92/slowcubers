<script lang="ts">
	import type { StoredSolve } from '#lib/timer/db.ts';
	import type { Penalty } from '#lib/timer/machine.ts';
	import { hasNoTime, parseTimeInput } from '#lib/timer/stats.ts';

	let {
		solve = $bindable(),
		fm = false,
		onsave
	}: {
		solve?: StoredSolve;
		fm?: boolean;
		onsave: (clientId: string, changes: { timeMs?: number; penalty: Penalty }) => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let text = $state('');
	let penalty = $state<Penalty>('none');
	let error = $state('');

	const PENALTIES = [
		['none', 'None'],
		['plus2', '+2'],
		['dnf', 'DNF']
	] as const;
	/** FMC has no +2 (see canHave). */
	const penalties = $derived(PENALTIES.filter(([p]) => !fm || p !== 'plus2'));

	function toText(s: StoredSolve) {
		if (hasNoTime(s)) return '';
		if (fm) return String(s.timeMs / 100);
		return (s.timeMs / 1000).toFixed(2);
	}

	$effect(() => {
		if (solve && !dialog?.open) {
			text = toText(solve);
			penalty = fm && solve.penalty === 'plus2' ? 'none' : solve.penalty;
			error = '';
			dialog?.showModal();
		}
	});

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!solve) return;
		// A DNF without a time may stay so.
		const keep = penalty === 'dnf' && hasNoTime(solve) && !text.trim();
		const ms = keep ? solve.timeMs : parseTimeInput(text, fm);
		if (ms === null) {
			error = fm ? 'Enter a move count like 28.' : 'Enter a time like 12.34 or 1:05.43.';
			return;
		}
		onsave(solve.clientId, { penalty, timeMs: ms === solve.timeMs ? undefined : ms });
		dialog?.close();
	}
</script>

<dialog
	bind:this={dialog}
	class="modal"
	aria-labelledby="edit-solve-title"
	onclose={() => (solve = undefined)}
>
	<form class="modal-box flex flex-col gap-4" onsubmit={submit} novalidate>
		<h2 id="edit-solve-title" class="text-lg font-bold">Edit solve</h2>
		<label class="floating-label">
			<span>{fm ? 'Moves' : 'Time'}</span>
			<input
				class={['input w-full font-mono', error && 'input-error']}
				bind:value={text}
				inputmode="decimal"
				placeholder={fm ? 'Moves' : 'Time'}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={error ? 'edit-solve-error' : 'edit-solve-hint'}
			/>
		</label>
		{#if error}
			<p id="edit-solve-error" class="text-sm text-error">{error}</p>
		{:else}
			<p id="edit-solve-hint" class="text-sm text-base-content/70">
				Changing the time marks the solve as manually entered.
			</p>
		{/if}
		<fieldset class="fieldset">
			<legend class="fieldset-legend">Penalty</legend>
			<div class="join">
				{#each penalties as [value, label] (value)}
					<input
						class="btn join-item"
						type="radio"
						name="penalty"
						aria-label={label}
						{value}
						bind:group={penalty}
					/>
				{/each}
			</div>
		</fieldset>
		<div class="modal-action">
			<button type="button" class="btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="submit" class="btn btn-primary">Save</button>
		</div>
	</form>
	<form method="dialog" class="modal-backdrop"><button tabindex="-1">close</button></form>
</dialog>
