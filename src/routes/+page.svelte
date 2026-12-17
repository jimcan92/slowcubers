<script lang="ts">
	import { Timer, Trophy, IdCard, Store } from '@lucide/svelte';

	const features = [
		{ icon: Timer, title: 'Solve tracker', body: 'Built-in timer with official-style scrambles, Ao5, Ao12 and PBs for every WCA event.' },
		{ icon: Trophy, title: 'Leaderboards', body: 'See where you stand in the country, your region, your city and your school.' },
		{ icon: IdCard, title: 'WCA ID link', body: 'Connect your WCA profile so official results sit next to your practice times.' },
		{ icon: Store, title: 'Cube stores', body: 'Find local shops selling cubes and accessories. Listings only; buy from the store directly.' }
	];
</script>

<svelte:head><title>SlowCubers · Speedcubing community</title></svelte:head>

<section class="py-8 text-center sm:py-14">
	<h1 class="text-4xl font-extrabold tracking-tight sm:text-5xl">
		Every solve counts, <span class="text-teal-600">even the slow ones.</span>
	</h1>
	<p class="muted mx-auto mt-4 max-w-xl text-lg">
		SlowCubers is a home for cubers across the Philippines and beyond. Track your solves, watch your
		averages drop, and see how you rank near you.
	</p>
	<div class="mt-8 flex flex-wrap justify-center gap-3">
		<a href="/timer" class="btn-primary px-5 py-3 text-base"><Timer class="size-5" /> Start timing</a>
		<a href="/leaderboard" class="btn-secondary px-5 py-3 text-base"><Trophy class="size-5" /> Leaderboards</a>
	</div>
</section>

<section class="grid gap-4 sm:grid-cols-2">
	{#each features as f (f.title)}
		<div class="card p-5">
			<f.icon class="size-6 text-teal-600" />
			<h2 class="mt-3 font-semibold">{f.title}</h2>
			<p class="muted mt-1 text-sm">{f.body}</p>
		</div>
	{/each}
</section>
