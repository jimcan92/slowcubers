<script lang="ts">
	import { tick, untrack } from 'svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { clearSession, deleteSession, mergeSession } from '#lib/states/solve-actions.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { defaultSessionId, type StoredSession } from '#lib/timer/db.ts';

	let {
		open = $bindable(false),
		session,
		sessions
	}: {
		open?: boolean;
		/** The open session of the timer. */
		session?: StoredSession;
		sessions: StoredSession[];
	} = $props();

	type Ask = 'merge' | 'clear' | 'delete';

	const uid = $props.id();
	let name = $state('');
	let target = $state('');
	/** What waits for a confirmation. */
	let ask = $state<Ask>();
	let backButton = $state<HTMLButtonElement>();

	const others = $derived(sessions.filter((s) => s.id !== session?.id));
	const into = $derived(others.find((s) => s.id === target));
	const count = $derived(timer.solves.length);
	const solves = $derived(
		count === 1 ? '1 solve' : count ? `${count.toLocaleString('en')} solves` : ''
	);
	const first = $derived(session && session.id === defaultSessionId(session.eventId));

	const question = $derived.by(() => {
		const all = `${session?.name}${solves && ` and its ${solves}`}`;
		if (ask === 'merge') return `Merge ${all} into ${into?.name}?`;
		if (ask === 'delete') return `Delete ${all}?`;
		return `Clear the ${solves} of ${session?.name}?`;
	});
	const LABEL = { merge: 'Merge', clear: 'Clear solves', delete: 'Delete session' };

	$effect(() => {
		if (!open) return;
		// A sync may read the sessions again meanwhile: what was typed stays.
		name = untrack(() => session?.name) ?? '';
		target = '';
		ask = undefined;
	});

	async function confirm(what: Ask) {
		ask = what;
		// The button that was pressed is gone, and with it the focus.
		await tick();
		backButton?.focus();
	}

	async function back() {
		const from = ask;
		ask = undefined;
		await tick();
		document.getElementById(`${uid}-${from}`)?.focus();
	}

	function rename(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = name.trim();
		if (!session || !trimmed) return;
		if (trimmed !== session.name) void timer.renameSession(session.id, trimmed);
		open = false;
	}

	function run() {
		if (!session) return;
		if (ask === 'merge' && into) void mergeSession(session, into);
		if (ask === 'clear') void clearSession(session);
		if (ask === 'delete') void deleteSession(session);
		open = false;
	}
</script>

<Modal bind:open title="Edit session">
	{#if ask}
		<p id="{uid}-question" class="wrap-anywhere">{question}</p>
	{:else}
		<div class="flex flex-col gap-4">
			<form id="{uid}-form" class="fieldset" onsubmit={rename}>
				<label class="fieldset-legend" for="{uid}-name">Session name</label>
				<input id="{uid}-name" class="input w-full" bind:value={name} maxlength="40" required />
			</form>
			{#if others.length}
				<form
					class="fieldset"
					onsubmit={(e) => {
						e.preventDefault();
						if (into) void confirm('merge');
					}}
				>
					<label class="fieldset-legend" for="{uid}-into">Merge into another session</label>
					<div class="flex gap-2">
						<select id="{uid}-into" class="select min-w-0 flex-1" bind:value={target} required>
							<option value="" disabled>Choose a session</option>
							{#each others as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
						</select>
						<button id="{uid}-merge" type="submit" class="btn">Merge</button>
					</div>
				</form>
			{/if}
			<div class="flex flex-wrap gap-2">
				<button
					id="{uid}-clear"
					type="button"
					class="btn btn-soft"
					disabled={!count}
					onclick={() => confirm('clear')}
				>
					Clear solves
				</button>
				{#if !first}
					<button
						id="{uid}-delete"
						type="button"
						class="btn btn-soft"
						onclick={() => confirm('delete')}
					>
						Delete session
					</button>
				{/if}
			</div>
			{#if first}
				<p class="text-sm text-base-content/70">
					Every event keeps its first session, so this one cannot be deleted.
				</p>
			{/if}
		</div>
	{/if}
	{#snippet actions()}
		{#if ask}
			<button
				bind:this={backButton}
				type="button"
				class="btn"
				aria-describedby="{uid}-question"
				onclick={back}
			>
				Back
			</button>
			<button
				type="button"
				class={['btn', ask === 'merge' ? 'btn-primary' : 'btn-error']}
				onclick={run}
			>
				{LABEL[ask]}
			</button>
		{:else}
			<button type="button" class="btn" onclick={() => (open = false)}>Cancel</button>
			<button type="submit" form="{uid}-form" class="btn btn-primary">Save</button>
		{/if}
	{/snippet}
</Modal>
