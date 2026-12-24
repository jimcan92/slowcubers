<script lang="ts">
	import { groupsOf } from '#lib/algs/groups.ts';
	import type { AlgCase } from '#lib/algs/sets.ts';
	import Moves from '#lib/components/timer/Moves.svelte';
	import CaseImage from './CaseImage.svelte';

	let { cases, onopen }: { cases: AlgCase[]; onopen: (c: AlgCase) => void } = $props();

	const id = $props.id();
</script>

{#each groupsOf(cases) as group, i (group.name)}
	<section class="flex flex-col gap-2" aria-labelledby="{id}-{i}">
		<h2 id="{id}-{i}" class="text-lg font-semibold">{group.name}</h2>
		<ul class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
			{#each group.cases as c (c.id)}
				<li>
					<button
						type="button"
						class="flex h-full w-full cursor-pointer flex-col items-center gap-2 rounded-box border border-base-300 p-2 text-center hover:bg-base-200"
						aria-haspopup="dialog"
						onclick={() => onopen(c)}
					>
						<!-- The name follows as text, so the picture need not be read out too. -->
						<span aria-hidden="true"><CaseImage case={c} class="size-20 lg:size-24" /></span>
						<span class="text-sm font-semibold">{c.name}</span>
						<span class="font-mono text-xs text-base-content/70">
							<Moves scramble={c.algs[0]} />
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/each}
