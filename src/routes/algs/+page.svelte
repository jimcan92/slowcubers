<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ALG_SETS, findSet, type AlgCase } from '#lib/algs/sets.ts';
	import CaseDialog from '#lib/components/algs/CaseDialog.svelte';
	import CaseGrid from '#lib/components/algs/CaseGrid.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { practice } from '#lib/states/practice.svelte.ts';
	import { toasts } from '#lib/states/toast.svelte.ts';

	const set = $derived(findSet(page.url.searchParams.get('set') ?? '') ?? ALG_SETS[0]);
	let opened = $state.raw<AlgCase>();

	onMount(() => {
		practice
			.init()
			.catch(() => toasts.show('Could not open your practice times.', { kind: 'error' }));
	});
</script>

<svelte:head><title>Algorithms · SlowCubers</title></svelte:head>

<div class="flex flex-col gap-4">
	<PageTitle />
	<div class="flex flex-wrap items-center gap-3">
		<nav class="tabs tabs-box w-fit" aria-label="Algorithm sets">
			{#each ALG_SETS as s (s.id)}
				<a
					href={resolve(`/algs?set=${s.id}`)}
					class={['tab', s === set ? 'tab-active' : 'text-base-content opacity-100']}
					aria-current={s === set ? 'page' : undefined}
				>
					{s.label}
				</a>
			{/each}
		</nav>
		<a class="btn btn-primary" href={resolve(`/practice?set=${set.id}`)}>Practice {set.label}</a>
		<!-- Phones have it on /more. -->
		<a class="btn btn-soft max-lg:hidden" href={resolve('/cube')}>3D cube</a>
	</div>
	<p class="text-base-content/70">{set.name}</p>
	<CaseGrid cases={set.cases} onopen={(c) => (opened = c)} />
</div>

<CaseDialog bind:case={opened} />
