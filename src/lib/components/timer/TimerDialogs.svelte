<script lang="ts">
	import { ui } from '#lib/states/ui.svelte.ts';
	import AverageDialog from './AverageDialog.svelte';
	import DeleteSolveDialog from './DeleteSolveDialog.svelte';
	import ImportDialog from './ImportDialog.svelte';
	import SettingsDialog from './SettingsDialog.svelte';
	import SolveDialog from './SolveDialog.svelte';

	/** A dialog reports its close late, when another one may be open already: only close itself. */
	function set(name: NonNullable<typeof ui.dialog>, open: boolean) {
		if (open) ui.dialog = name;
		else if (ui.dialog === name) ui.dialog = null;
	}
</script>

<SolveDialog bind:id={ui.solve} />
<AverageDialog bind:pick={ui.average} />
<SettingsDialog bind:open={() => ui.dialog === 'settings', (v) => set('settings', v)} />
<ImportDialog bind:open={() => ui.dialog === 'import', (v) => set('import', v)} />
<DeleteSolveDialog />
