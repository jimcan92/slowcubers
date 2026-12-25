<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import Modal from '#lib/components/Modal.svelte';
	import { copyText, deleteSolve, moveSolve } from '#lib/states/solve-actions.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import type { StoredSolve } from '#lib/timer/db.ts';
	import { solveText } from '#lib/timer/share.ts';
	import { formatSolve } from '#lib/timer/stats.ts';
	import CommentField from './CommentField.svelte';
	import LastSolveActions from './LastSolveActions.svelte';
	import Moves from './Moves.svelte';
	import ScrambleModal from './ScrambleModal.svelte';
	import ScramblePreview from './ScramblePreview.svelte';

	let {
		id = $bindable(),
		solves = timer.solves
	}: {
		id?: string;
		/** The list on screen, which gives the solve its number. */
		solves?: StoredSolve[];
	} = $props();

	const uid = $props.id();
	let zoomed = $state(false);

	// Read live, so a penalty change shows at once.
	const index = $derived(id ? solves.findIndex((s) => s.clientId === id) : -1);
	const solve = $derived(solves[index]);
	const SOURCE = { manual: 'Typed in', import: 'Imported', offline: 'Offline', timer: '' };

	const elsewhere = $derived(timer.sessions.filter((s) => s.id !== solve?.sessionId));
	let target = $state('');
	$effect(() => {
		// Nothing chosen for the last solve counts for this one.
		void id;
		target = '';
	});

	function move(e: SubmitEvent) {
		e.preventDefault();
		const to = elsewhere.find((s) => s.id === target);
		if (!solve || !to) return;
		const moved = solve;
		// Undo is in a toast, which an open dialog covers.
		id = undefined;
		void moveSolve(moved, to);
	}

	const when = (t: number) =>
		new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<Modal bind:open={() => !!solve, (v) => !v && (id = undefined)} title="Solve {index + 1}">
	{#if solve}
		<div class="flex flex-col gap-4">
			<div class="text-center">
				<p class="font-mono text-5xl font-bold tabular-nums" data-testid="solve-time">
					{formatSolve(timer.eventId, solve)}
				</p>
				<p class="mt-2 text-sm text-base-content/70">
					{when(solve.createdAt)}{SOURCE[solve.source] ? ` · ${SOURCE[solve.source]}` : ''}
				</p>
			</div>
			<LastSolveActions
				{solve}
				label="This solve"
				onpenalty={(p) => timer.setPenalty(solve.clientId, p)}
				ondelete={() => {
					const target = solve.clientId;
					id = undefined;
					deleteSolve(target);
				}}
			/>
			{#if solve.scramble}
				<button
					type="button"
					title="Show scramble larger"
					aria-haspopup="dialog"
					onclick={() => (zoomed = true)}
					class="cursor-pointer rounded-box bg-base-200 p-3 text-center font-mono break-words hover:bg-base-300"
				>
					<Moves scramble={solve.scramble} />
				</button>
				<ScramblePreview
					eventId={timer.eventId}
					scramble={solve.scramble}
					onclick={() => (zoomed = true)}
				/>
			{/if}
			{#key solve.clientId}
				<CommentField {solve} />
			{/key}
			{#if elsewhere.length}
				<form class="fieldset" onsubmit={move}>
					<label class="fieldset-legend" for="{uid}-move">Move to session</label>
					<div class="flex gap-2">
						<select id="{uid}-move" class="select min-w-0 flex-1" bind:value={target} required>
							<option value="" disabled>Choose a session</option>
							{#each elsewhere as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
						</select>
						<button type="submit" class="btn">Move</button>
					</div>
				</form>
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		<button
			type="button"
			class="btn btn-primary"
			onclick={() => copyText(solveText(timer.eventId, solve))}
		>
			<CopyIcon class="size-4" aria-hidden="true" />Copy solve
		</button>
	{/snippet}
</Modal>

<ScrambleModal bind:open={zoomed} eventId={timer.eventId} scramble={solve?.scramble ?? ''} />
