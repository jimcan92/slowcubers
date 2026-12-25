<script lang="ts" module>
	/** The value of "All sessions". */
	export const ALL = 'all';
</script>

<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { StoredSession } from '#lib/timer/db.ts';
	import SessionDialog from './SessionDialog.svelte';

	let {
		sessions,
		value,
		compact = false,
		all = false,
		onselect,
		oncreate = () => {}
	}: {
		sessions: StoredSession[];
		value: string;
		/** Only the select, for the phone header. */
		compact?: boolean;
		/** Offer all sessions together: `value` and `onselect` may be ALL. */
		all?: boolean;
		onselect: (id: string) => void;
		oncreate?: (name: string) => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let name = $state('');
	let editing = $state(false);

	const current = $derived(sessions.find((s) => s.id === value));

	function create() {
		name = `Session ${sessions.length + 1}`;
		dialog?.showModal();
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = name.trim();
		if (!trimmed) return;
		oncreate(trimmed);
		dialog?.close();
	}
</script>

<div class={['flex min-w-0 items-center gap-1', compact && 'flex-1']}>
	<select
		class="select min-w-0 flex-1"
		aria-label="Session"
		{value}
		onchange={(e) => onselect(e.currentTarget.value)}
	>
		{#if all}<option value={ALL}>All sessions</option>{/if}
		{#each sessions as s (s.id)}
			<option value={s.id}>{s.name}</option>
		{/each}
	</select>
	{#if !compact}
		<button
			type="button"
			class="btn btn-square btn-ghost"
			aria-label="New session"
			title="New session"
			onclick={create}
		>
			<PlusIcon class="size-5" />
		</button>
		<button
			type="button"
			class="btn btn-square btn-ghost"
			aria-label="Edit session"
			title="Edit session"
			aria-haspopup="dialog"
			onclick={() => (editing = true)}
			disabled={!current}
		>
			<PencilIcon class="size-5" />
		</button>
	{/if}
</div>

<dialog bind:this={dialog} class="modal" aria-labelledby="session-dialog-title">
	<form class="modal-box" onsubmit={submit}>
		<h2 id="session-dialog-title" class="text-lg font-bold">New session</h2>
		<label class="floating-label mt-4 block">
			<span>Session name</span>
			<input
				class="input w-full"
				bind:value={name}
				maxlength="40"
				required
				placeholder="Session name"
			/>
		</label>
		<div class="modal-action">
			<button type="button" class="btn" onclick={() => dialog?.close()}>Cancel</button>
			<button type="submit" class="btn btn-primary">Create</button>
		</div>
	</form>
	<form method="dialog" class="modal-backdrop"><button tabindex="-1">close</button></form>
</dialog>

{#if !compact}
	<SessionDialog bind:open={editing} session={current} {sessions} />
{/if}
