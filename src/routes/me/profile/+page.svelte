<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import PlacePicker from '#lib/geo/PlacePicker.svelte';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data, form } = $props();

	const errors = $derived<Record<string, string | undefined>>(form?.errors ?? {});

	// svelte-ignore state_referenced_locally
	let country = $state(data.profile.countryCode);
	// svelte-ignore state_referenced_locally
	let displayName = $state(data.profile.displayName);
	const saving = new Busy();
</script>

<svelte:head><title>Edit profile · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div>
		<nav class="breadcrumbs max-lg:hidden" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/more')}>More</a></li>
				<li><span aria-current="page">Edit profile</span></li>
			</ul>
		</nav>
		<PageTitle />
		<p class="flex flex-wrap items-center gap-x-3 text-base-content/70">
			<span>@{data.profile.handle}</span>
			<a class="link" href={resolve('/u/[handle]', { handle: data.profile.handle })}>
				View public profile
			</a>
		</p>
	</div>

	<form
		method="POST"
		action="?/profile"
		class="card border border-base-300 bg-base-100"
		use:enhance={saving.submit('profile')}
	>
		<div class="card-body gap-3">
			<label class="fieldset">
				<span class="fieldset-legend">Display name</span>
				<input
					name="displayName"
					class="input w-full"
					class:input-error={errors.displayName}
					required
					minlength="2"
					maxlength="40"
					bind:value={displayName}
				/>
				{#if errors.displayName}<span class="label whitespace-normal text-error">
						{errors.displayName}
					</span>{/if}
			</label>
			<label class="fieldset">
				<span class="fieldset-legend">Country</span>
				<select name="country" class="select w-full" bind:value={country}>
					{#each data.countries as c (c.code)}
						<option value={c.code}>{c.name}</option>
					{/each}
				</select>
			</label>
			{#if country === 'PH'}
				<PlacePicker
					regions={data.place.regions}
					selection={data.place.selection}
					level1={data.place.level1}
					level2={data.place.level2}
					{errors}
				/>
			{/if}
			<div class="card-actions items-center justify-end">
				{#if form?.saved}<span role="status" class="text-sm text-success">Saved</span>{/if}
				<button class="btn btn-primary" aria-busy={!!saving.current}>
					{#if saving.current}<span class="loading loading-sm loading-spinner"></span>{/if}
					Save profile
				</button>
			</div>
		</div>
	</form>
</section>
