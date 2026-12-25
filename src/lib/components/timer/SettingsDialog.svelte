<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import {
		HOLD_CHOICES,
		SIZES,
		timer,
		type Size,
		type TimerSettings
	} from '#lib/states/timer.svelte.ts';
	import { exportSolves } from '#lib/states/solve-actions.ts';
	import { ui } from '#lib/states/ui.svelte.ts';
	import { goSidewaysOnTap } from '#lib/utils/sideways.ts';
	import { canKeepAwake } from '#lib/utils/wake-lock.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	/** The two-hand timer needs a touch screen, also when that is not the main input. */
	const coarse = new MediaQuery('any-pointer: coarse', false);

	type Flag = 'inspection' | 'sound' | 'hideTime' | 'preview' | 'typing' | 'keepAwake';
	const FLAGS: { key: Flag; label: string }[] = [
		{ key: 'inspection', label: 'WCA inspection (15 s)' },
		{ key: 'sound', label: 'Sound cues' },
		{ key: 'hideTime', label: 'Hide time while solving' },
		{ key: 'preview', label: 'Show scramble drawing' },
		{ key: 'typing', label: 'Type times instead of timing' },
		...(canKeepAwake()
			? [{ key: 'keepAwake' as const, label: 'Keep screen on (uses more battery)' }]
			: [])
	];
	const SIZE_LABEL: Record<Size, string> = { s: 'S', m: 'M', l: 'L', xl: 'XL' };
	const SIZE_NAME: Record<Size, string> = {
		s: 'Small',
		m: 'Medium',
		l: 'Large',
		xl: 'Extra large'
	};
	const SHORTCUTS = [
		['Space', 'Start; any key stops'],
		['Esc', 'Cancel inspection'],
		['Alt+N', 'New scramble'],
		['Alt+1', 'Last solve: no penalty'],
		['Alt+2', 'Last solve: +2'],
		['Alt+3', 'Last solve: DNF'],
		['Alt+Z', 'Delete the last solve']
	];
	const set = (patch: Partial<TimerSettings>) => timer.saveSettings(patch);
</script>

{#snippet sizes(name: 'timerSize' | 'scrambleSize', legend: string)}
	<fieldset class="flex items-center justify-between gap-4 py-2">
		<legend class="float-left">{legend}</legend>
		<div class="join">
			{#each SIZES as s (s)}
				<input
					class="btn join-item btn-sm"
					type="radio"
					{name}
					aria-label={SIZE_LABEL[s]}
					title={SIZE_NAME[s]}
					checked={timer.settings[name] === s}
					onchange={() => set({ [name]: s })}
				/>
			{/each}
		</div>
	</fieldset>
{/snippet}

<Modal bind:open title="Timer settings">
	<div class="flex flex-col divide-y divide-base-300">
		{#each FLAGS as f (f.key)}
			<label class="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-2">
				{f.label}
				<input
					type="checkbox"
					class="toggle checked:toggle-primary"
					checked={timer.settings[f.key]}
					onchange={(e) => set({ [f.key]: e.currentTarget.checked })}
				/>
			</label>
		{/each}
		<label class="flex items-center justify-between gap-4 py-2">
			Hold before starting
			<select
				class="select w-28 select-sm"
				value={timer.settings.holdMs}
				onchange={(e) => set({ holdMs: Number(e.currentTarget.value) })}
			>
				{#each HOLD_CHOICES as h (h)}
					<option value={h}>{h === 0 ? 'None' : `${h / 1000} s`}</option>
				{/each}
			</select>
		</label>
		{#if coarse.current}
			<div class="flex items-center justify-between gap-4 py-3">
				<div>
					Two-hand timer
					<p class="text-sm text-base-content/70">Lay the phone flat. Both hands start and stop.</p>
				</div>
				<a
					href={resolve('/two-hand')}
					class="btn btn-soft btn-sm"
					aria-label="Open two-hand timer"
					onclick={(e) => {
						goSidewaysOnTap(e);
						open = false;
					}}
				>
					Open
				</a>
			</div>
		{/if}
		{@render sizes('timerSize', 'Timer size')}
		{@render sizes('scrambleSize', 'Scramble size')}
		<div class="flex items-center justify-between gap-4 py-3">
			<div>
				Solves
				<p class="text-sm text-base-content/70">
					Import from csTimer or Twisty Timer. Export all to a csTimer file.
				</p>
			</div>
			<div class="flex shrink-0 gap-2 max-sm:flex-col">
				<button type="button" class="btn btn-soft btn-sm" onclick={() => (ui.dialog = 'import')}>
					<DownloadIcon class="size-4" aria-hidden="true" />Import
				</button>
				<button type="button" class="btn btn-soft btn-sm" onclick={exportSolves}>
					<UploadIcon class="size-4" aria-hidden="true" />Export
				</button>
			</div>
		</div>
		{#if pwa.install}
			<div class="py-3"><InstallApp /></div>
		{/if}
	</div>
	<p class="mt-2 text-sm text-base-content/70">Blindfolded events skip inspection.</p>

	<!-- Phones and tablets have no keyboard, as a rule. -->
	<div class="mt-5 max-lg:hidden">
		<h3 class="mb-2 font-semibold">Keyboard shortcuts</h3>
		<dl class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
			{#each SHORTCUTS as [keys, what] (keys)}
				<dt><kbd class="kbd kbd-sm">{keys}</kbd></dt>
				<dd>{what}</dd>
			{/each}
		</dl>
	</div>
	<div class="mt-5 border-t border-base-300 pt-4"><LegalLinks /></div>
	{#snippet actions()}
		<button type="button" class="btn btn-primary" onclick={() => (open = false)}>Done</button>
	{/snippet}
</Modal>
