<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import BoxIcon from '@lucide/svelte/icons/box';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import LogInIcon from '@lucide/svelte/icons/log-in';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import TrophyIcon from '@lucide/svelte/icons/trophy';
	import UserIcon from '@lucide/svelte/icons/user';
	import UsersIcon from '@lucide/svelte/icons/users';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { friendRequests } from '#lib/states/friends.svelte.ts';

	let { data } = $props();

	type Row = { href: string; label: string; icon: Component; requests?: number };

	const account = $derived.by((): Row[] => {
		if (data.profile) {
			return [
				{
					href: resolve('/u/[handle]', { handle: data.profile.handle }),
					label: 'My profile',
					icon: UserIcon
				},
				{
					href: resolve('/friends'),
					label: 'Friends',
					icon: UsersIcon,
					requests: friendRequests.count
				},
				{ href: resolve('/me/settings'), label: 'Settings', icon: SettingsIcon }
			];
		}
		// Every other account page sends them there too.
		if (data.user) {
			return [{ href: resolve('/welcome'), label: 'Finish your profile', icon: UserIcon }];
		}
		if (data.features.providers.length) {
			return [{ href: resolve('/login'), label: 'Log in', icon: LogInIcon }];
		}
		return [];
	});
	const rows = $derived<Row[]>([
		{ href: resolve('/leaderboards/official'), label: 'Rankings', icon: TrophyIcon },
		{ href: resolve('/cube'), label: '3D cube', icon: BoxIcon },
		...account
	]);
</script>

<svelte:head><title>More · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-xl flex-col gap-5">
	<PageTitle />
	<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d above -->
	<ul class="list rounded-box border border-base-300">
		{#each rows as { href, label, icon: Icon, requests } (href)}
			<li>
				<a {href} class="list-row items-center hover:bg-base-200 active:bg-base-200">
					<Icon class="size-5 text-base-content/70" aria-hidden="true" />
					<span>{label}</span>
					{#if requests}
						<span>
							<span class="badge badge-sm badge-primary" aria-hidden="true">
								{requests > 9 ? '9+' : requests}
							</span>
							<span class="sr-only">
								, {requests} friend {requests === 1 ? 'request' : 'requests'}
							</span>
						</span>
					{/if}
					<ChevronRightIcon class="size-5 text-base-content/50" aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<div class="border-t border-base-300 pt-4 lg:hidden"><LegalLinks /></div>
</section>
