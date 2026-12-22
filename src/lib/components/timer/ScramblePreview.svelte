<script lang="ts">
	import { eventLabel } from '#lib/timer/events.ts';
	import { drawScramble } from '#lib/timer/scrambler.ts';

	let {
		eventId,
		scramble,
		class: cls = 'h-36'
	}: { eventId: string; scramble: string; class?: string } = $props();

	// TNoodle's SVG, shown through an <img> data URL: it never becomes live DOM.
	let src = $state<string>();
	let failed = $state(false);

	$effect(() => {
		const id = eventId;
		const alg = scramble;
		let alive = true;
		src = undefined;
		failed = false;
		drawScramble(id, alg)
			.then((svg) => {
				if (alive) src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
			})
			.catch(() => {
				if (alive) failed = true;
			});
		return () => {
			alive = false;
		};
	});
</script>

{#if failed}
	<p class={['grid w-full place-items-center text-sm text-base-content/70', cls]}>
		The preview could not load.
	</p>
{:else if src}
	<img
		{src}
		alt="{eventLabel(eventId)} after this scramble"
		class={['w-full object-contain', cls]}
		data-testid="scramble-image"
	/>
{:else}
	<div class={['w-full', cls]} role="status" aria-label="Drawing the scramble"></div>
{/if}
