<script lang="ts">
	import Icon from '@lucide/svelte/icons/user';
	import MapPinIcon from '@lucide/svelte/icons/map-pin';
	import SchoolIcon from '@lucide/svelte/icons/school';
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { formatTime } from '#lib/stats-core.ts';
	import { page } from '$app/state';

	let { data } = $props();
	const p = $derived(data.profile);
</script>

<svelte:head>
	<title>{p ? `${p.displayName} (@${p.handle})` : `@${page.params.handle}`} · SlowCubers</title>
</svelte:head>

{#if !p}
	<ComingSoon title={`@${page.params.handle}`} intro="Personal bests, WCA badge and ranks.">
		<EmptyState
			icon={Icon}
			title="Profiles are on the way"
			body="Public profiles open once accounts are live."
		/>
	</ComingSoon>
{:else}
	<section class="flex flex-col gap-6">
		<header class="flex items-center gap-4">
			<div class="avatar avatar-placeholder">
				<div class="w-16 rounded-full bg-primary text-primary-content">
					<span class="text-xl" aria-hidden="true">{p.initials}</span>
				</div>
			</div>
			<div class="min-w-0">
				<h1 class="truncate text-2xl font-bold" data-testid="display-name">{p.displayName}</h1>
				<p class="text-base-content/70">@{p.handle}</p>
				<div class="mt-1 flex flex-wrap gap-2 text-sm text-base-content/70">
					{#if p.place}
						<span class="inline-flex items-center gap-1" data-testid="place">
							<MapPinIcon class="size-4" aria-hidden="true" />{p.place}
						</span>
					{/if}
					{#if p.school}
						<span class="inline-flex items-center gap-1" data-testid="school">
							<SchoolIcon class="size-4" aria-hidden="true" />{p.school}
						</span>
					{/if}
				</div>
			</div>
		</header>

		<!-- WCA badge slot (P3) -->

		<div>
			<h2 class="mb-2 text-lg font-semibold">Personal bests</h2>
			{#if p.pbs.length === 0}
				<p class="text-base-content/70">No synced solves yet.</p>
			{:else}
				<div class="overflow-x-auto rounded-box border border-base-300">
					<table class="table">
						<thead>
							<tr>
								<th>Event</th><th class="text-right">Single</th><th class="text-right">Ao5</th><th
									class="text-right"
								>
									Ao12
								</th>
							</tr>
						</thead>
						<tbody>
							{#each p.pbs as pb (pb.eventId)}
								<tr>
									<td>{pb.eventName}</td>
									<td class="text-right font-mono">{formatTime(pb.single)}</td>
									<td class="text-right font-mono">{formatTime(pb.ao5)}</td>
									<td class="text-right font-mono">{formatTime(pb.ao12)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</div>
	</section>
{/if}
