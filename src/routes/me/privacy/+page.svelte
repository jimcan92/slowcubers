<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data, form } = $props();

	const errors = $derived<Record<string, string | undefined>>(form?.errors ?? {});

	// svelte-ignore state_referenced_locally
	let showSchool = $state(data.profile.showSchool);
	const saving = new Busy();
</script>

<svelte:head><title>Privacy settings · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-8 lg:py-4">
	<div class="max-lg:hidden">
		<nav class="breadcrumbs" aria-label="Breadcrumb">
			<ul>
				<li><a href={resolve('/more')}>More</a></li>
				<li><span aria-current="page">Privacy settings</span></li>
			</ul>
		</nav>
		<PageTitle />
	</div>

	<form
		method="POST"
		action="?/privacy"
		class="card border border-base-300 bg-base-100"
		use:enhance={saving.submit('privacy')}
	>
		<div class="card-body gap-3">
			<label class="flex cursor-pointer items-start justify-between gap-3">
				<span>Show my school on my profile and in school ranks</span>
				<input
					type="checkbox"
					name="showSchool"
					class="toggle toggle-primary"
					bind:checked={showSchool}
					data-testid="show-school"
				/>
			</label>
			{#if data.profile.minor && showSchool}
				<label class="flex cursor-pointer items-start gap-3">
					<input type="checkbox" name="guardian" class="checkbox checkbox-primary" required />
					<span>My parent or guardian knows I am showing my school.</span>
				</label>
				{#if errors.guardian}<span class="text-sm text-error">{errors.guardian}</span>{/if}
			{/if}
			<label class="flex cursor-pointer items-start justify-between gap-3">
				<span>Hide my WCA ID from my profile</span>
				<input
					type="checkbox"
					name="hideWcaId"
					class="toggle toggle-primary"
					checked={data.profile.hideWcaId}
					data-testid="hide-wca"
				/>
			</label>
			<div class="card-actions items-center justify-end">
				{#if form?.saved}<span role="status" class="text-sm text-success">Saved</span>{/if}
				<button class="btn btn-primary" aria-busy={!!saving.current}>
					{#if saving.current}<span class="loading loading-sm loading-spinner"></span>{/if}
					Save privacy
				</button>
			</div>
		</div>
	</form>
</section>
