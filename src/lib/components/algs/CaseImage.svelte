<script lang="ts">
	import { pictureOf } from '#lib/algs/picture.ts';
	import type { AlgCase } from '#lib/algs/sets.ts';

	let { case: shown, class: cls = 'size-20' }: { case: AlgCase; class?: string } = $props();

	const picture = $derived(pictureOf(shown));
	const size = $derived(picture.size + 0.1);
</script>

<!-- The cube is as dark as a real one in every theme, so its colours always stand out. -->
<svg
	viewBox="{-size} {-size} {2 * size} {2 * size}"
	role="img"
	aria-label={shown.name}
	class={['shrink-0', cls]}
	stroke-linejoin="round"
>
	<polygon class="body" points={picture.body.join(' ')} />
	{#each picture.stickers as s (s.at)}
		<polygon class="sticker {s.paint}" points={s.corners.join(' ')} />
	{/each}
	{#each picture.arrows as a, i (i)}
		<g class="arrow">
			<line x1={a.from[0]} y1={a.from[1]} x2={a.to[0]} y2={a.to[1]} />
			{#each a.heads as head, n (n)}
				<polygon points={head.join(' ')} />
			{/each}
		</g>
	{/each}
</svg>

<style>
	.body {
		fill: #18181b;
		stroke: #18181b;
		stroke-width: 0.2;
	}
	/* The outline only rounds the corners. */
	.sticker {
		fill: var(--paint);
		stroke: var(--paint);
		stroke-width: 0.08;
	}
	.U {
		--paint: #fde047;
	}
	.R {
		--paint: #f97316;
	}
	.F {
		--paint: #16a34a;
	}
	.D {
		--paint: #ffffff;
	}
	.L {
		--paint: #dc2626;
	}
	.B {
		--paint: #2563eb;
	}
	.other {
		--paint: #71717a;
	}
	.any {
		--paint: #34343a;
	}
	.arrow {
		fill: #18181b;
		stroke: #18181b;
	}
	.arrow line {
		stroke-width: 0.13;
	}
	.arrow polygon {
		stroke-width: 0.04;
	}
</style>
