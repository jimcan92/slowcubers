<script lang="ts">
	import { untrack } from 'svelte';
	import { groupsOf } from '#lib/algs/groups.ts';
	import type { AlgCase, AlgSet } from '#lib/algs/sets.ts';
	import Modal from '#lib/components/Modal.svelte';
	import CaseImage from './CaseImage.svelte';

	let {
		open = $bindable(false),
		set,
		picked,
		ondone
	}: {
		open?: boolean;
		set: AlgSet;
		/** Ids of the cases picked now. */
		picked: string[];
		/** Only Done changes the pick; closing the dialog in another way leaves it as it was. */
		ondone: (ids: string[]) => void;
	} = $props();

	let draft = $state.raw<string[]>([]);
	/** Going back in the browser may change the set: then the draft is not about it any more. */
	let openedFor: AlgSet | undefined;
	$effect.pre(() => {
		if (!open) {
			openedFor = undefined;
		} else if (openedFor && openedFor !== set) {
			open = false;
		} else {
			openedFor = set;
			draft = untrack(() => picked);
		}
	});

	const count = (cases: AlgCase[]) => cases.filter((c) => draft.includes(c.id)).length;

	function toggle(cases: AlgCase[], on: boolean) {
		const ids = cases.map((c) => c.id);
		const rest = draft.filter((id) => !ids.includes(id));
		draft = on ? [...rest, ...ids] : rest;
	}

	function done() {
		// In the order of the set, whatever was ticked first.
		ondone(set.cases.map((c) => c.id).filter((id) => draft.includes(id)));
		open = false;
	}
</script>

<Modal bind:open title="{set.label} cases to practice" wide>
	<div class="flex flex-col gap-5">
		<div class="flex items-center gap-2">
			<button type="button" class="btn btn-soft" onclick={() => toggle(set.cases, true)}>
				All
			</button>
			<button type="button" class="btn btn-soft" onclick={() => toggle(set.cases, false)}>
				None
			</button>
			<p class="ml-auto text-sm" aria-live="polite">
				{draft.length ? `${draft.length} of ${set.cases.length} picked` : 'Pick at least one case.'}
			</p>
		</div>
		{#each groupsOf(set.cases) as group (group.name)}
			{@const on = count(group.cases)}
			<fieldset>
				<legend class="mb-2">
					<label class="flex cursor-pointer items-center gap-3 font-semibold">
						<input
							type="checkbox"
							class="checkbox checked:checkbox-primary"
							checked={on === group.cases.length}
							indeterminate={on > 0 && on < group.cases.length}
							onchange={(e) => toggle(group.cases, e.currentTarget.checked)}
						/>
						{group.name}
					</label>
				</legend>
				<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
					{#each group.cases as c (c.id)}
						<label
							class="flex cursor-pointer items-center gap-2 rounded-field border border-base-300 p-2 text-sm hover:bg-base-200"
						>
							<input
								type="checkbox"
								class="checkbox checked:checkbox-primary"
								checked={draft.includes(c.id)}
								onchange={(e) => toggle([c], e.currentTarget.checked)}
							/>
							<!-- Its name follows as text. -->
							<span aria-hidden="true"><CaseImage case={c} class="size-12" /></span>
							<span class="min-w-0">{c.name}</span>
						</label>
					{/each}
				</div>
			</fieldset>
		{/each}
	</div>
	{#snippet actions()}
		<button type="button" class="btn btn-primary" disabled={!draft.length} onclick={done}>
			Done
		</button>
	{/snippet}
</Modal>
