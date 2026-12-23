<script lang="ts" module>
	/** The value of "All sessions". */
	export const ALL = 'all';
</script>

<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { StoredSession } from '#lib/timer/db.ts';

	let {
		sessions,
		value,
		compact = false,
		all = false,
		onselect,
		oncreate = () => {},
		onrename = () => {}
	}: {
		sessions: StoredSession[];
		value: string;
		/** Only the select, for the phone header. */
		compact?: boolean;
		/** Offer all sessions together: `value` and `onselect` may be ALL. */
		all?: boolean;
		onselect: (id: string) => void;
		oncreate?: (name: string) => void;
		onrename?: (id: string, name: string) => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let mode = $state<'create' | 'rename'>('create');
	let name = $state('');

	const current = $derived(sessions.find((s) => s.id === value));

	function open(m: 'create' | 'rename') {
		mode = m;
		name = m === 'rename' ? (current?.name ?? '') : `Session ${sessions.length + 1}`;
		dialog?.showModal();
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = name.trim();
		if (!trimmed) return;
		if (mode === 'create') oncreate(trimmed);
		else onrename(value, trimmed);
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
			onclick={() => open('create')}
		>
			<PlusIcon class="size-5" />
		</button>
		<button
			type="button"
			class="btn btn-square btn-ghost"
			aria-label="Rename session"
			title="Rename session"
			onclick={() => open('rename')}
			disabled={!current}
		>
			<PencilIcon class="size-5" />
		</button>
	{/if}
</div>

<dialog bind:this={dialog} class="modal" aria-labelledby="session-dialog-title">
	<form class="modal-box" onsubmit={submit}>
		<h2 id="session-dialog-title" class="text-lg font-bold">
			{mode === 'create' ? 'New session' : 'Rename session'}
		</h2>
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
			<button type="submit" class="btn btn-primary">{mode === 'create' ? 'Create' : 'Save'}</button>
		</div>
	</form>
	<form method="dialog" class="modal-backdrop"><button tabindex="-1">close</button></form>
</dialog>
