<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { cleanComment, COMMENT_MAX, type StoredSolve } from '#lib/timer/db.ts';

	/** Make a new one for each solve: it saves for the solve it started with. */
	let { solve }: { solve: StoredSolve } = $props();

	const uid = $props.id();
	const { clientId, comment } = untrack(() => solve);
	let text = $state(comment ?? '');
	let saved = cleanComment(comment);

	function save() {
		const next = cleanComment(text);
		if (next === saved) return;
		saved = next;
		timer
			.setComment(clientId, next)
			.catch(() => toasts.show('Could not save the comment.', { kind: 'error' }));
	}

	// Escape and the back button close the dialog without leaving the field.
	onDestroy(save);
</script>

<!-- So does closing the tab or the app, on phones without any other sign. -->
<svelte:document onvisibilitychange={save} />

<div class="fieldset">
	<label class="fieldset-legend" for="{uid}-comment">Comment</label>
	<textarea
		id="{uid}-comment"
		class="textarea w-full"
		rows="2"
		maxlength={COMMENT_MAX}
		bind:value={text}
		onblur={save}></textarea>
</div>
