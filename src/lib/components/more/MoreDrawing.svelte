<script lang="ts" module>
	export type Drawing =
		'rankings' | 'cube' | 'profile' | 'friends' | 'settings' | 'new-profile' | 'login';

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

{#snippet toggle(y: number, on: boolean, width: number)}
	<rect x="2" {y} {width} height="5" rx="2.5" class="fill-base-content/35" />
	<rect
		x="62"
		y={y - 5}
		width="32"
		height="15"
		rx="7.5"
		class={on ? 'fill-primary' : 'fill-base-content/25'}
	/>
	<circle
		cx={on ? 86.5 : 69.5}
		cy={y + 2.5}
		r="5"
		class={on ? ['fill-primary-content transition-transform duration-200', SLIDE] : 'fill-base-100'}
	/>
{/snippet}

{#snippet solves(x: number, y: number, width: number)}
	<rect {x} {y} {width} height="4" rx="2" class="fill-primary" />
	<rect {x} y={y + 7} width={width * 0.8} height="4" rx="2" class="fill-secondary" />
	<rect {x} y={y + 14} width={width * 0.9} height="4" rx="2" class="fill-accent" />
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
	{:else if name === 'settings'}
		{@render toggle(6, true, 44)}
		{@render toggle(25.5, false, 32)}
		{@render toggle(45, true, 38)}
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
