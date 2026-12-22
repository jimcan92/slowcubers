<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PlacePicker from '#lib/geo/PlacePicker.svelte';

	let { data, form } = $props();

	const HANDLE_PATTERN = '[A-Za-z0-9_]{3,20}';

	const errors = $derived<Record<string, string | undefined>>(form?.errors ?? {});
	// svelte-ignore state_referenced_locally
	let country = $state(form?.values?.country ?? data.defaultCountry);
	// svelte-ignore state_referenced_locally
	let age = $state(form?.values?.ageBracket ?? '');
	// svelte-ignore state_referenced_locally
	let handle = $state(form?.values?.handle ?? '');
	// svelte-ignore state_referenced_locally
	let displayName = $state(form?.values?.displayName ?? data.suggestedName ?? '');
	let submitting = $state(false);
</script>

<svelte:head><title>Welcome · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-md flex-col gap-5 py-4">
	<div>
		<h1 class="text-2xl font-bold">Welcome to SlowCubers</h1>
		<p class="mt-1 text-base-content/70">
			Set up your profile. It takes under a minute and you can change most of it later.
		</p>
	</div>

	{#if !data.loggedIn}
		<div role="status" class="alert">
			<span>Log in first to set up your profile.</span>
			<a href={resolve('/login')} class="btn btn-sm btn-primary">Log in</a>
		</div>
	{:else}
		{#if errors._}
			<div role="alert" class="alert alert-error"><span>{errors._}</span></div>
		{/if}
		<form
			method="POST"
			class="flex flex-col gap-4"
			novalidate={age === 'under_13'}
			use:enhance={() => {
				submitting = true;
				return async ({ update }) => {
					await update({ reset: false });
					submitting = false;
				};
			}}
		>
			<div class="fieldset">
				<label for="handle" class="fieldset-legend">Handle</label>
				<div class="input w-full" class:input-error={errors.handle}>
					<span class="text-base-content/60" aria-hidden="true">@</span>
					<input
						id="handle"
						name="handle"
						required
						minlength="3"
						maxlength="20"
						pattern={HANDLE_PATTERN}
						autocapitalize="none"
						autocomplete="username"
						spellcheck="false"
						bind:value={handle}
						aria-invalid={errors.handle ? 'true' : undefined}
						aria-describedby="handle-help"
					/>
				</div>
				<span id="handle-help" class="label whitespace-normal {errors.handle ? 'text-error' : ''}">
					{errors.handle ?? '3 to 20 lowercase letters, numbers or _. You cannot change it later.'}
				</span>
			</div>

			<label class="fieldset">
				<span class="fieldset-legend">Display name</span>
				<input
					name="displayName"
					class="input w-full"
					class:input-error={errors.displayName}
					required
					minlength="2"
					maxlength="40"
					autocomplete="nickname"
					bind:value={displayName}
					aria-invalid={errors.displayName ? 'true' : undefined}
				/>
				<span class="label whitespace-normal {errors.displayName ? 'text-error' : ''}">
					{errors.displayName ?? 'Shown on your profile and in rankings. A nickname is fine.'}
				</span>
			</label>

			<fieldset class="fieldset">
				<legend class="fieldset-legend">Your age</legend>
				{#each [['under_13', 'Under 13'], ['13_17', '13 to 17'], ['18_plus', '18 or older']] as [value, label] (value)}
					<label class="flex cursor-pointer items-center gap-3 py-1">
						<input
							type="radio"
							name="ageBracket"
							class="radio radio-primary"
							{value}
							bind:group={age}
							required
						/>
						{label}
					</label>
				{/each}
				{#if errors.ageBracket}<span class="label whitespace-normal text-error">
						{errors.ageBracket}
					</span>{/if}
				<span class="label whitespace-normal">We only keep the bracket, never your birthday.</span>
			</fieldset>

			{#if age === 'under_13'}
				<div role="alert" class="alert alert-warning">
					<span>
						SlowCubers accounts are for ages 13 and up. If you continue, we delete this login right
						away and keep nothing. You can still use the timer without an account.
					</span>
				</div>
			{:else}
				<label class="fieldset">
					<span class="fieldset-legend">Country</span>
					<select name="country" class="select w-full" bind:value={country} required>
						{#each data.countries as c (c.code)}
							<option value={c.code}>{c.name}</option>
						{/each}
					</select>
				</label>

				{#if country === 'PH'}
					<PlacePicker
						regions={data.regions}
						selection={{
							region: form?.values?.region || null,
							province: form?.values?.province || null,
							city: form?.values?.city || null
						}}
						level1={form?.level1 ?? []}
						level2={form?.level2 ?? []}
						{errors}
					/>
				{/if}

				<label class="flex cursor-pointer items-start gap-3">
					<input type="checkbox" name="privacy" class="checkbox checkbox-primary" required />
					<span>
						I have read the <a class="link" href={resolve('/privacy')} target="_blank">
							privacy notice
						</a>
						and the <a class="link" href={resolve('/terms')} target="_blank">terms</a>.
					</span>
				</label>
				{#if errors.privacy}<span class="text-sm text-error">{errors.privacy}</span>{/if}

				{#if age === '13_17'}
					<label class="flex cursor-pointer items-start gap-3">
						<input type="checkbox" name="kidsNotice" class="checkbox checkbox-primary" required />
						<span>
							I have read the <a class="link" href={resolve('/privacy/kids')} target="_blank">
								notice for cubers aged 13 to 17
							</a>.
						</span>
					</label>
					{#if errors.kidsNotice}<span class="text-sm text-error">{errors.kidsNotice}</span>{/if}
				{/if}
			{/if}

			<button class="btn {age === 'under_13' ? 'btn-error' : 'btn-primary'}" disabled={submitting}>
				{#if submitting}<span class="loading loading-sm loading-spinner"></span>{/if}
				{age === 'under_13' ? 'Delete this login' : 'Finish'}
			</button>
		</form>
	{/if}
</section>
