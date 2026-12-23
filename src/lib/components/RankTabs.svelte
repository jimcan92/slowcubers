<script lang="ts">
	import { resolve } from '$app/paths';

	let {
		current,
		event,
		type
	}: {
		current: 'ph' | 'world' | 'records';
		/** Kept when switching between the Philippines and the world. */
		event?: string;
		type?: string;
	} = $props();

	const kept = $derived(event && type ? `event=${event}&type=${type}` : '');
	const official = resolve('/leaderboards/official');
	const tabs = $derived([
		{ id: 'ph', label: 'Philippines', href: official + (kept && `?${kept}`) },
		{ id: 'world', label: 'World', href: `${official}?scope=world${kept && `&${kept}`}` },
		{ id: 'records', label: 'Records', href: resolve('/leaderboards/records') }
	]);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d above -->
<nav class="tabs tabs-box w-fit" aria-label="Rankings">
	{#each tabs as tab (tab.id)}
		<a
			href={tab.href}
			class={['tab', current === tab.id ? 'tab-active' : 'text-base-content opacity-100']}
			aria-current={current === tab.id ? 'page' : undefined}
		>
			{tab.label}
		</a>
	{/each}
</nav>
