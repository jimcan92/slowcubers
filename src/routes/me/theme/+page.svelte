<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { Busy } from '#lib/states/busy.svelte.ts';
	import { SYSTEM, THEMES, theme as themeState } from '#lib/states/theme.svelte.ts';

	let { data, form } = $props();

	// svelte-ignore state_referenced_locally
	let themePref = $state(data.profile.theme);
	const saving = new Busy();
</script>

<svelte:head><title>Theme · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div class="max-lg:hidden">
		<nav class="breadcrumbs" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/more')}>More</a></li>
				<li><span aria-current="page">Theme</span></li>
			</ul>
		</nav>
		<PageTitle />
	</div>

	<form
		method="POST"
		action="?/theme"
		class="card border border-base-300 bg-base-100"
		use:enhance={saving.submit('theme', {
			onsuccess: (formData) => themeState.set(String(formData.get('theme') ?? SYSTEM))
		})}
	>
		<div class="card-body gap-3">
			<select name="theme" class="select w-full" aria-label="Theme" bind:value={themePref}>
				<option value={SYSTEM}>System</option>
				{#each THEMES as t (t.id)}
					<option value={t.id}>{t.label}</option>
				{/each}
			</select>
			<div class="card-actions items-center justify-end">
				{#if form?.saved}<span role="status" class="text-sm text-success">Saved</span>{/if}
				<button class="btn btn-primary" aria-busy={!!saving.current}>
					{#if saving.current}<span class="loading loading-sm loading-spinner"></span>{/if}
					Save theme
				</button>
			</div>
		</div>
	</form>
</section>
