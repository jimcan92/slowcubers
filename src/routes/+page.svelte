<script lang="ts">
	import TimerIcon from '@lucide/svelte/icons/timer';
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import IdCardIcon from '@lucide/svelte/icons/id-card';
	import StoreIcon from '@lucide/svelte/icons/store';

	const features = [
		{ icon: TimerIcon, title: 'Solve tracker', body: 'Built-in timer with official-style scrambles, Ao5, Ao12 and PBs for every WCA event.' },
		{ icon: TrophyIcon, title: 'Leaderboards', body: 'See where you stand in the country, your region, your city and your school.' },
		{ icon: IdCardIcon, title: 'WCA ID link', body: 'Connect your WCA profile so official results sit next to your practice times.' },
		{ icon: StoreIcon, title: 'Cube stores', body: 'Find local shops selling cubes and accessories. Listings only; buy from the store directly.' }
	];
</script>

<svelte:head><title>SlowCubers · Speedcubing community</title></svelte:head>

<section class="hero py-8 sm:py-14">
	<div class="hero-content max-w-2xl flex-col text-center">
		<h1 class="text-4xl font-extrabold tracking-tight sm:text-5xl">
			Every solve counts, <span class="text-primary">even the slow ones.</span>
		</h1>
		<p class="text-lg text-base-content/70">
			SlowCubers is a home for cubers across the Philippines and beyond. Track your solves, watch
			your averages drop, and see how you rank near you.
		</p>
		<div class="mt-4 flex flex-wrap justify-center gap-3">
			<div class="aura aura-rainbow">
				<a href="/timer" class="btn btn-primary btn-lg"><TimerIcon class="size-5" /> Start timing</a>
			</div>
			<a href="/leaderboard" class="btn btn-outline btn-lg"><TrophyIcon class="size-5" /> Leaderboards</a>
		</div>
	</div>
</section>

<section class="grid gap-4 sm:grid-cols-2">
	{#each features as f (f.title)}
		<div class="card border border-base-300 bg-base-100 shadow-sm">
			<div class="card-body">
				<f.icon class="size-6 text-primary" />
				<h2 class="card-title">{f.title}</h2>
				<p class="text-base-content/70">{f.body}</p>
			</div>
		</div>
	{/each}
</section>
