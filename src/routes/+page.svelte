<script lang="ts">
	import TimerIcon from '@lucide/svelte/icons/timer';
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import IdCardIcon from '@lucide/svelte/icons/id-card';
	import StoreIcon from '@lucide/svelte/icons/store';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';

	const features = [
		{ icon: TimerIcon, title: 'Solve tracker', body: 'Built-in timer with official-style scrambles, Ao5, Ao12 and PBs for every WCA event.' },
		{ icon: TrophyIcon, title: 'Leaderboards', body: 'See where you stand in the country, your region, your city and your school.' },
		{ icon: IdCardIcon, title: 'WCA ID link', body: 'Connect your WCA profile so official results sit next to your practice times.' },
		{ icon: StoreIcon, title: 'Cube stores', body: 'Find local shops selling cubes and accessories. Listings only; buy from the store directly.' }
	];
</script>

<svelte:head><title>SlowCubers · Speedcubing community</title></svelte:head>

<section class="flex flex-col items-center gap-4 py-8 text-center sm:py-14">
	<h1 class="text-4xl font-extrabold tracking-tight sm:text-5xl">
		Every solve counts, <span class="text-primary">even the slow ones.</span>
	</h1>
	<p class="max-w-xl text-lg text-muted-foreground">
		SlowCubers is a home for cubers across the Philippines and beyond. Track your solves, watch your
		averages drop, and see how you rank near you.
	</p>
	<div class="mt-4 flex flex-wrap justify-center gap-3">
		<Button href="/timer" size="lg"><TimerIcon data-icon="inline-start" />Start timing</Button>
		<Button href="/leaderboard" size="lg" variant="outline"><TrophyIcon data-icon="inline-start" />Leaderboards</Button>
	</div>
</section>

<section class="grid gap-4 sm:grid-cols-2">
	{#each features as f (f.title)}
		<Card.Root>
			<Card.Header>
				<f.icon class="text-primary" />
				<Card.Title>{f.title}</Card.Title>
				<Card.Description>{f.body}</Card.Description>
			</Card.Header>
		</Card.Root>
	{/each}
</section>
