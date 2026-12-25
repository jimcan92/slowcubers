<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import LegalLinks from '#lib/components/LegalLinks.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { bestOnDevice } from '#lib/components/more/best-on-device.ts';
	import MoreDrawing, { type Drawing } from '#lib/components/more/MoreDrawing.svelte';
	import { friendRequests } from '#lib/states/friends.svelte.ts';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import { timer } from '#lib/states/timer.svelte.ts';
	import { initials } from '#lib/utils/initials.ts';
	import { goSidewaysOnTap } from '#lib/utils/sideways.ts';

	let { data } = $props();
	const uid = $props.id();

	/** `detail`: empty while it is not known yet, which keeps its line. */
	type Card = {
		href: string;
		label: string;
		detail: string;
		drawing: Drawing;
		requests?: number;
		onclick?: (e: MouseEvent) => void;
	};

	/** The two-hand timer needs a touch screen. Known at once: this page only renders in the browser. */
	const coarse = new MediaQuery('any-pointer: coarse');

	const member = $derived(data.profile && data.user ? data.user.id : null);
	/** The 3x3 best of a member; null without one. */
	let best = $state.raw<{ of: string; time: string | null }>();

	$effect(() => {
		const of = member;
		// Read again after a sync, or when another tab changed something.
		void timer.solves;
		if (!of) return;
		let current = true;
		// First the timer opens the solves, and gives a new member those made logged out.
		timer
			.init()
			.then(() => bestOnDevice(of, '333'))
			// The timer page reports solves that cannot be read.
			.catch(() => null)
			.then((time) => {
				if (current) best = { of, time };
			});
		return () => (current = false);
	});

	const profileDetail = $derived.by(() => {
		if (best?.of !== member) return '';
		return best?.time ? `3x3 best ${best.time}` : 'Your public page';
	});

	const requestsText = (n: number) => `${n} friend ${n === 1 ? 'request' : 'requests'}`;

	/** The pages of a member's account. */
	const account = $derived.by((): Card[] => {
		if (!data.user || !data.profile) return [];
		const requests = friendRequests.count;
		return [
			{
				href: resolve('/u/[handle]', { handle: data.profile.handle }),
				label: 'My profile',
				detail: profileDetail,
				drawing: 'profile'
			},
			{
				href: resolve('/friends'),
				label: 'Friends',
				detail: requests ? requestsText(requests) : 'Compare your times',
				drawing: 'friends',
				requests
			},
			{
				href: resolve('/me/profile'),
				label: 'Edit profile',
				detail: 'Name, country and place',
				drawing: 'edit-profile'
			},
			{
				href: resolve('/me/wca'),
				label: 'WCA ID',
				detail: 'Your official results',
				drawing: 'wca-id'
			},
			{
				href: resolve('/me/privacy'),
				label: 'Privacy',
				detail: 'What others can see',
				drawing: 'privacy'
			},
			{
				href: resolve('/me/theme'),
				label: 'Theme',
				detail: 'Colours of the app',
				drawing: 'theme'
			},
			{
				href: resolve('/me/login'),
				label: 'Login',
				detail:
					data.profile.notice === 'fb_removed'
						? 'Your Facebook link was removed'
						: 'Login methods and log out',
				drawing: 'login-methods'
			},
			{
				href: resolve('/me/data'),
				label: 'Your data',
				detail: 'Download or delete',
				drawing: 'your-data'
			},
			...(data.profile.role === 'admin'
				? [
						{
							href: resolve('/admin'),
							label: 'App usage',
							detail: 'How many people use SlowCubers',
							drawing: 'app-usage' as const
						}
					]
				: [])
		];
	});
	/** What leads a visitor to an account. */
	const start = $derived.by((): Card[] => {
		if (member) return [];
		// Every other account page sends them there too.
		if (data.user) {
			return [
				{
					href: resolve('/welcome'),
					label: 'Finish your profile',
					detail: 'Keep your solves on all devices',
					drawing: 'new-profile'
				}
			];
		}
		if (data.features.providers.length) {
			return [
				{
					href: resolve('/login'),
					label: 'Log in',
					detail: 'Keep your solves on all devices',
					drawing: 'login'
				}
			];
		}
		return [];
	});
	const cards = $derived<Card[]>([
		{
			href: resolve('/leaderboards/official'),
			label: 'Rankings',
			detail: 'World and Philippines, all events',
			drawing: 'rankings'
		},
		{
			href: resolve('/cube'),
			label: '3D cube',
			detail: 'Turn it, scramble it, watch it solve',
			drawing: 'cube'
		},
		...(coarse.current
			? [
					{
						href: resolve('/two-hand'),
						label: 'Two-hand timer',
						detail: 'Use the phone like a Stackmat',
						drawing: 'two-hand' as const,
						onclick: goSidewaysOnTap
					}
				]
			: []),
		...start
	]);
</script>

<!-- The first card takes two columns, and the last one what is left of its row: of two columns, or
     of three where there is room. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -- hrefs are resolve()d above -->
{#snippet list(of: Card[])}
	<ul
		class="grid grid-cols-2 gap-3 *:first:col-span-2 max-[30rem]:*:last:even:col-span-2 min-[30rem]:grid-cols-3 min-[30rem]:*:last:nth-[3n]:col-span-3 min-[30rem]:*:last:nth-[3n+4]:col-span-2"
	>
		{#each of as { href, label, detail, drawing, requests, onclick } (href)}
			<li
				class="group @container relative grid rounded-box border border-base-300 bg-base-200 p-3 transition-[scale,border-color] duration-200 hover:border-base-content/40 active:border-base-content/40 motion-safe:active:scale-98 sm:p-4"
			>
				<!-- A wide card has its drawing beside the text. -->
				<div
					class="flex flex-col gap-2 @min-[15rem]:flex-row-reverse @min-[15rem]:items-center @min-[15rem]:justify-between"
				>
					<!-- The podium stands on the edge of its card, which is higher in a row of three. -->
					<MoreDrawing
						name={drawing}
						initials={data.profile ? initials(data.profile.displayName) : ''}
						class={drawing === 'rankings'
							? '-mb-3 h-14 self-end min-[30rem]:h-24 sm:-mb-4'
							: 'h-14 self-start @min-[15rem]:self-center'}
					/>
					<div class="min-w-0">
						<p class="font-semibold">
							<!-- Its ::after covers the card, so all of it is the link, named by its label only. -->
							<a
								{href}
								{onclick}
								class="outline-none after:absolute after:inset-0 after:rounded-box after:outline-offset-2 after:outline-primary focus-visible:after:outline-2"
								aria-describedby={requests ? undefined : `${uid}-${drawing}`}
							>
								<span>{label}</span>
								{#if requests}
									<span>
										<span class="badge badge-sm badge-primary" aria-hidden="true">
											{requests > 9 ? '9+' : requests}
										</span>
										<span class="sr-only">, {requestsText(requests)}</span>
									</span>
								{/if}
							</a>
						</p>
						<p id="{uid}-{drawing}" class="min-h-5 text-sm text-pretty text-base-content/90">
							{detail}
						</p>
					</div>
				</div>
			</li>
		{/each}
	</ul>
{/snippet}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<svelte:head><title>More · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-3xl flex-col gap-4 lg:gap-5">
	<PageTitle />
	{@render list(cards)}
	{#if member}
		<section aria-labelledby="{uid}-account" class="flex flex-col gap-3">
			<h2 id="{uid}-account" class="text-lg font-semibold">Account</h2>
			{@render list(account)}
			{#if pwa.install}
				<div class="card border border-base-300 bg-base-100">
					<div class="card-body"><InstallApp /></div>
				</div>
			{/if}
		</section>
	{/if}
	<div class="border-t border-base-300 pt-4 lg:hidden"><LegalLinks /></div>
</section>
