<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';
	import { eventLabel } from '#lib/timer/events.ts';
	import { ImportError, parseImport, type ParsedImport } from '#lib/timer/import.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let parsed = $state.raw<ParsedImport>();
	let error = $state('');
	let busy = $state(false);

	const total = $derived(parsed?.sessions.reduce((n, s) => n + s.solves.length, 0) ?? 0);
	const solvesText = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'solve' : 'solves'}`;

	$effect(() => {
		if (!open) {
			parsed = undefined;
			error = '';
		}
	});

	async function choose(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		parsed = undefined;
		error = '';
		if (!file) return;
		try {
			parsed = parseImport(await file.text(), timer.eventId);
		} catch (err) {
			error = err instanceof ImportError ? err.message : 'This file could not be read.';
		}
	}

	async function run() {
		if (!parsed) return;
		busy = true;
		try {
			const { added, duplicates } = await timer.importFile(parsed);
			open = false;
			toasts.show(
				added
					? `Imported ${solvesText(added)}.${duplicates ? ` ${solvesText(duplicates)} already here.` : ''}`
					: 'Nothing new: these solves are already here.',
				{ kind: added ? 'success' : 'info', ms: 8000 }
			);
		} catch {
			error = 'The solves could not be saved in this browser. Nothing was imported.';
		} finally {
			busy = false;
		}
	}
</script>

<Modal bind:open title="Import solves">
	<div class="flex flex-col gap-4">
		<ul class="flex list-disc flex-col gap-1 pl-5 text-sm">
			<li><strong>csTimer:</strong> Export, then “Export to file”.</li>
			<li>
				<strong>Twisty Timer:</strong> Export/Import, then “Export”, then “For backup”. A one-puzzle
				export also works: it goes into {eventLabel(timer.eventId)}, the event you have open.
			</li>
			<li><strong>SlowCubers:</strong> Export, in the timer settings.</li>
		</ul>
		<label class="flex flex-col gap-2 font-medium">
			Export file
			<input type="file" class="file-input w-full" onchange={choose} disabled={busy} />
		</label>
		<p class="text-sm text-base-content/70">
			The file is read on this device. Importing it again later adds only new solves.
		</p>
		{#if error}
			<div role="alert" class="alert alert-soft alert-error">{error}</div>
		{/if}
		{#if parsed}
			<section aria-label="What is in the file" data-testid="import-summary">
				<h3 class="font-semibold">{parsed.source}: {solvesText(total)}</h3>
				<ul class="mt-2 divide-y divide-base-300 text-sm">
					{#each parsed.sessions as s (s.id)}
						<li class="flex justify-between gap-4 py-2">
							<span class="min-w-0 truncate">{eventLabel(s.eventId)} · {s.name}</span>
							<span class="shrink-0 text-base-content/70">{solvesText(s.solves.length)}</span>
						</li>
					{/each}
				</ul>
				{#if parsed.skipped.length}
					<p class="mt-2 text-sm">
						Skipped, not a WCA event here:
						{parsed.skipped.map((s) => `${s.name} (${s.count.toLocaleString()})`).join(', ')}.
					</p>
				{/if}
				{#if parsed.unreadable}
					<p class="mt-2 text-sm">{solvesText(parsed.unreadable)} could not be read.</p>
				{/if}
			</section>
		{/if}
	</div>
	{#snippet actions()}
		<button type="button" class="btn" onclick={() => (open = false)}>Cancel</button>
		<button type="button" class="btn btn-primary" disabled={!total || busy} onclick={run}>
			{#if busy}<span class="loading loading-sm loading-spinner"></span>{/if}
			{total ? `Import ${solvesText(total)}` : 'Import'}
		</button>
	{/snippet}
</Modal>
