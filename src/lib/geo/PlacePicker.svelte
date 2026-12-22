<script lang="ts">
	import { fetchChildren, type Place, type PlaceSelection } from './places.ts';

	let {
		regions,
		selection,
		level1 = [],
		level2 = [],
		errors = {},
		disabled = false
	}: {
		regions: Place[];
		selection: PlaceSelection;
		level1?: Place[];
		level2?: Place[];
		errors?: Record<string, string | undefined>;
		disabled?: boolean;
	} = $props();

	// The picker owns its state after the first render; the server re-renders it on errors.
	// svelte-ignore state_referenced_locally
	let region = $state(selection.region ?? '');
	// svelte-ignore state_referenced_locally
	let mid = $state(
		selection.province ?? (level1[0]?.level === 'city' ? (selection.city ?? '') : '')
	);
	// svelte-ignore state_referenced_locally
	let city = $state(level1[0]?.level === 'city' ? '' : (selection.city ?? ''));
	// svelte-ignore state_referenced_locally
	let midOptions = $state<Place[]>(level1);
	// svelte-ignore state_referenced_locally
	let cityOptions = $state<Place[]>(level2);
	let loading = $state(false);
	let loadError = $state(false);

	const midIsCity = $derived(midOptions[0]?.level === 'city');

	async function load(parent: string): Promise<Place[]> {
		loading = true;
		loadError = false;
		try {
			return await fetchChildren(parent);
		} catch {
			loadError = true;
			return [];
		} finally {
			loading = false;
		}
	}

	async function onRegion() {
		mid = '';
		city = '';
		midOptions = [];
		cityOptions = [];
		if (region) midOptions = await load(region);
	}

	async function onMid() {
		city = '';
		cityOptions = [];
		if (mid && !midIsCity) cityOptions = await load(mid);
	}
</script>

<div class="flex flex-col gap-3">
	<label class="fieldset">
		<span class="fieldset-legend">Region</span>
		<select
			name="region"
			class="select w-full"
			class:select-error={errors.region}
			bind:value={region}
			onchange={onRegion}
			required
			{disabled}
			aria-invalid={errors.region ? 'true' : undefined}
		>
			<option value="">Choose a region</option>
			{#each regions as r (r.code)}
				<option value={r.code}>{r.name}</option>
			{/each}
		</select>
		{#if errors.region}<span class="label whitespace-normal text-error">{errors.region}</span>{/if}
	</label>

	{#if midOptions.length}
		<label class="fieldset">
			<span class="fieldset-legend">
				{midIsCity ? 'City or municipality' : 'Province'}
				<span class="font-normal text-base-content/60">(optional)</span>
			</span>
			<select
				name={midIsCity ? 'city' : 'province'}
				class="select w-full"
				class:select-error={midIsCity ? errors.city : errors.province}
				bind:value={mid}
				onchange={onMid}
				{disabled}
			>
				<option value="">{midIsCity ? 'Choose a city' : 'Choose a province'}</option>
				{#each midOptions as p (p.code)}
					<option value={p.code}>{p.name}</option>
				{/each}
			</select>
			{#if midIsCity ? errors.city : errors.province}
				<span class="label whitespace-normal text-error">
					{midIsCity ? errors.city : errors.province}
				</span>
			{/if}
		</label>
	{/if}

	{#if cityOptions.length && !midIsCity}
		<label class="fieldset">
			<span class="fieldset-legend">
				City or municipality <span class="font-normal text-base-content/60">(optional)</span>
			</span>
			<select
				name="city"
				class="select w-full"
				class:select-error={errors.city}
				bind:value={city}
				{disabled}
			>
				<option value="">Choose a city</option>
				{#each cityOptions as c (c.code)}
					<option value={c.code}>{c.name}</option>
				{/each}
			</select>
			{#if errors.city}<span class="label whitespace-normal text-error">{errors.city}</span>{/if}
		</label>
	{/if}

	{#if loading}
		<span class="loading loading-sm loading-dots" aria-label="Loading places"></span>
	{/if}
	{#if loadError}
		<p role="alert" class="text-sm text-error">Couldn't load places. Check your connection.</p>
	{/if}
	<p class="text-sm text-base-content/70">Only your city or province is shown on your profile.</p>
</div>
