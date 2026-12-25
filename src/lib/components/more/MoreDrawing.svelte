<script lang="ts" module>
	export type Drawing =
		| 'rankings'
		| 'cube'
		| 'two-hand'
		| 'profile'
		| 'friends'
		| 'edit-profile'
		| 'wca-id'
		| 'privacy'
		| 'theme'
		| 'login-methods'
		| 'your-data'
		| 'app-usage'
		| 'new-profile'
		| 'login';

	/** The top, front and right of a real cube after F R U' B2 L D2 R', each from its top left. */
	const FACES = [
		{ at: 'matrix(8 4 -8 4 48 4)', stickers: 'UDUUUBUUB' },
		{ at: 'matrix(8 4 0 8 24 16)', stickers: 'BLDUFLUUL' },
		{ at: 'matrix(8 -4 0 8 48 28)', stickers: 'LLBFRDFRD' }
	];
	/** Of the drawings that are not as wide as the others. */
	const VIEW: Partial<Record<Drawing, string>> = { rankings: '0 0 80 56', cube: '22 2 52 52' };
	const RISE = 'motion-safe:group-hover:-translate-y-1 motion-safe:group-active:-translate-y-1';
	const TURN = 'motion-safe:group-hover:rotate-12 motion-safe:group-active:rotate-12';
	const SLIDE = 'motion-safe:group-hover:-translate-x-1 motion-safe:group-active:-translate-x-1';
</script>

<script lang="ts">
	/** `initials`: on the avatar of `profile`. */
	let {
		name,
		initials = '',
		class: cls
	}: { name: Drawing; initials?: string; class?: string } = $props();
</script>

{#snippet person(x: number, y: number, body: string, head: string)}
	<g transform="translate({x} {y})">
		<!-- In the colour of the card, so the one behind ends before it. -->
		<circle r="19" class="fill-base-200" />
		<circle r="17" class={body} />
		<circle cy="-4" r="5.5" class={head} />
		<path d="M-10.5 13.4a10.5 9 0 0 1 21 0a17 17 0 0 1 -21 0z" class={head} />
	</g>
{/snippet}

<!-- The lines of text beside an avatar. -->
{#snippet lines()}
	<rect x="52" y="14" width="34" height="7" rx="3.5" class="fill-base-content/35" />
	<rect x="52" y="26" width="42" height="5" rx="2.5" class="fill-base-content/20" />
	<rect x="52" y="36" width="26" height="5" rx="2.5" class="fill-base-content/20" />
{/snippet}

{#snippet solves(x: number, y: number, width: number)}
	<rect {x} {y} {width} height="4" rx="2" class="fill-primary" />
	<rect {x} y={y + 7} width={width * 0.8} height="4" rx="2" class="fill-secondary" />
	<rect {x} y={y + 14} width={width * 0.9} height="4" rx="2" class="fill-accent" />
{/snippet}

<!-- A pad of the two-hand timer with a right hand on it, or a left one. -->
{#snippet hand(x: number, left: boolean)}
	<g class={['transition-transform duration-200', RISE]}>
		<rect {x} y="19" width="23" height="25" rx="4" class="fill-primary" />
		<path
			transform="translate({x + 11.5} 31.5) scale({left ? -0.75 : 0.75} 0.75) translate(-12 -12)"
			d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"
			class="fill-none stroke-primary-content stroke-2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</g>
{/snippet}

{#snippet step(x: number, height: number, place: number, colour: string, number: string)}
	<g
		class={['transition-transform duration-200', RISE]}
		style:transition-delay="{(3 - place) * 40}ms"
	>
		<!-- Longer than the picture, so nothing opens below it when it rises. -->
		<rect {x} y={56 - height} width="24" height={height + 8} rx="4" class={colour} />
		<text
			x={x + 12}
			y={56 - height + 15}
			text-anchor="middle"
			class={['text-xs font-bold', number]}
		>
			{place}
		</text>
	</g>
{/snippet}

<svg viewBox={VIEW[name] ?? '0 0 96 56'} aria-hidden="true" class={['w-auto shrink-0', cls]}>
	{#if name === 'rankings'}
		{@render step(0, 32, 2, 'fill-secondary', 'fill-secondary-content')}
		{@render step(28, 48, 1, 'fill-primary', 'fill-primary-content')}
		{@render step(56, 22, 3, 'fill-accent', 'fill-accent-content')}
	{:else if name === 'cube'}
		<g class={['origin-center [transform-box:fill-box] transition-transform duration-200', TURN]}>
			<!-- As dark as a real one in every theme, like the pictures of the cases. -->
			<path d="M48 4 72 16v24L48 52 24 40V16z" class="body" />
			{#each FACES as face (face.at)}
				<g transform={face.at}>
					{#each face.stickers as colour, i (i)}
						<rect
							x={(i % 3) + 0.08}
							y={Math.floor(i / 3) + 0.08}
							width="0.84"
							height="0.84"
							rx="0.14"
							class={colour}
						/>
					{/each}
				</g>
			{/each}
		</g>
	{:else if name === 'two-hand'}
		<!-- A phone on its side, with the scramble above the time. -->
		<rect y="3" width="96" height="50" rx="8" class="fill-base-content/35" />
		<rect x="3" y="6" width="90" height="44" rx="5" class="fill-base-100" />
		<rect x="26" y="10" width="44" height="4" rx="2" class="fill-base-content/35" />
		{@render hand(7, true)}
		{@render hand(66, false)}
		<text x="48" y="36" text-anchor="middle" class="time fill-base-content font-mono font-bold">
			9.87
		</text>
	{:else if name === 'profile'}
		<circle cx="24" cy="28" r="22" class="fill-primary" />
		<text
			x="24"
			y="28"
			text-anchor="middle"
			dominant-baseline="central"
			class="fill-primary-content text-lg font-medium"
		>
			{initials}
		</text>
		{@render lines()}
	{:else if name === 'friends'}
		{@render person(20, 28, 'fill-accent', 'fill-accent-content')}
		{@render person(76, 28, 'fill-secondary', 'fill-secondary-content')}
		{@render person(48, 28, 'fill-primary', 'fill-primary-content')}
	{:else if name === 'edit-profile'}
		<!-- A pencil that writes a line beside the avatar. -->
		{@render person(20, 28, 'fill-primary', 'fill-primary-content')}
		<rect x="44" y="45" width="48" height="5" rx="2.5" class="fill-base-content/35" />
		<g class={['transition-transform duration-200', SLIDE]}>
			<g transform="translate(56 42) rotate(45)">
				<path d="M0 0-5-10H5z" class="fill-base-content/35" />
				<rect x="-5" y="-38" width="10" height="28" class="fill-secondary" />
				<path d="M-5-40a5 5 0 0 1 10 0v3H-5z" class="fill-accent" />
			</g>
		</g>
	{:else if name === 'wca-id'}
		<!-- A card with a face, and the mark of a verified one. -->
		<rect x="2" y="5" width="80" height="46" rx="6" class="fill-base-content/35" />
		<rect x="5" y="8" width="74" height="40" rx="3.5" class="fill-base-100" />
		<path d="M5 16v-4.5A3.5 3.5 0 0 1 8.5 8h67a3.5 3.5 0 0 1 3.5 3.5V16z" class="fill-primary" />
		<circle cx="20" cy="27" r="5" class="fill-secondary" />
		<path d="M11 43a9 8 0 0 1 18 0z" class="fill-secondary" />
		<rect x="36" y="23" width="34" height="5" rx="2.5" class="fill-base-content/35" />
		<rect x="36" y="33" width="22" height="5" rx="2.5" class="fill-base-content/20" />
		<g class={['transition-transform duration-200', RISE]}>
			<circle cx="82" cy="42" r="13" class="fill-base-200" />
			<circle cx="82" cy="42" r="11" class="fill-accent" />
			<path
				d="m77 42.5 3.5 3.5 6.5-7"
				class="fill-none stroke-accent-content stroke-3"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</g>
	{:else if name === 'privacy'}
		<!-- An eye. -->
		<path d="M4 28Q48-20 92 28 48 76 4 28z" class="fill-base-content/35" />
		<path d="M11 28Q48-11 85 28 48 67 11 28z" class="fill-base-100" />
		<g class={['transition-transform duration-200', SLIDE]}>
			<circle cx="48" cy="28" r="14" class="fill-primary" />
			<circle cx="48" cy="28" r="6" class="fill-primary-content" />
		</g>
	{:else if name === 'theme'}
		<!-- A palette with the colours of the theme. -->
		<g class={['origin-center [transform-box:fill-box] transition-transform duration-200', TURN]}>
			<ellipse cx="48" cy="28" rx="46" ry="26" class="fill-base-content/35" />
			<circle cx="20" cy="31" r="7" class="fill-primary" />
			<circle cx="38" cy="15" r="7" class="fill-secondary" />
			<circle cx="62" cy="15" r="7" class="fill-accent" />
			<circle cx="73" cy="36" r="7" class="fill-base-200" />
		</g>
	{:else if name === 'login-methods'}
		<!-- A key. -->
		<g class={['transition-transform duration-200', SLIDE]}>
			<path d="M36 24h54v8h-5v10h-8V32h-6v7h-8v-7H36z" class="fill-secondary" />
			<circle cx="24" cy="28" r="14" class="fill-none stroke-primary stroke-8" />
		</g>
	{:else if name === 'your-data'}
		<!-- An arrow into a tray. -->
		<path
			d="M5 34v12a6 6 0 0 0 6 6h74a6 6 0 0 0 6-6V34"
			class="fill-none stroke-base-content/35 stroke-6"
			stroke-linecap="round"
		/>
		<path
			d="M43 5h10a2 2 0 0 1 2 2v13h10L48 41 31 20h10V7a2 2 0 0 1 2-2z"
			class={['fill-primary transition-transform duration-200', RISE]}
		/>
	{:else if name === 'app-usage'}
		<!-- A line that goes up. -->
		<path
			d="M8 4v44h82"
			class="fill-none stroke-base-content/35 stroke-4"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
		<g class={['transition-transform duration-200', RISE]}>
			<path
				d="m18 38 20-12 18 6 26-22"
				class="fill-none stroke-primary stroke-4"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
			<circle cx="38" cy="26" r="5" class="fill-secondary" />
			<circle cx="56" cy="32" r="5" class="fill-secondary" />
			<circle cx="82" cy="10" r="5" class="fill-accent" />
		</g>
	{:else if name === 'new-profile'}
		<circle
			cx="24"
			cy="28"
			r="21"
			class="fill-none stroke-primary stroke-2"
			stroke-dasharray="6 5"
			stroke-linecap="round"
		/>
		<path d="M24 19v18M15 28h18" class="stroke-primary stroke-3" stroke-linecap="round" />
		{@render lines()}
	{:else if name === 'login'}
		<!-- The same solves on a laptop and a phone. -->
		<rect x="10" y="5" width="58" height="38" rx="4" class="fill-base-content/35" />
		<rect x="13" y="8" width="52" height="32" rx="2" class="fill-base-100" />
		<rect x="2" y="44" width="74" height="6" rx="3" class="fill-base-content/35" />
		{@render solves(20, 15, 30)}
		<rect x="63" y="15" width="29" height="40" rx="6" class="fill-base-200" />
		<rect x="65" y="17" width="25" height="37" rx="4.5" class="fill-base-content/35" />
		<rect x="68" y="20" width="19" height="31" rx="2" class="fill-base-100" />
		{@render solves(71, 26, 13)}
	{/if}
</svg>

<style>
	.body {
		fill: #18181b;
		stroke: #18181b;
		stroke-width: 3;
		stroke-linejoin: round;
	}
	.time {
		font-size: 11px;
	}
	.U {
		fill: #fde047;
	}
	.R {
		fill: #f97316;
	}
	.F {
		fill: #16a34a;
	}
	.D {
		fill: #ffffff;
	}
	.L {
		fill: #dc2626;
	}
	.B {
		fill: #2563eb;
	}
</style>
