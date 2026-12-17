<script lang="ts">
	import { eventLabel } from '#lib/timer/events.ts';
	import { drawScramble } from '#lib/timer/scrambler.ts';

	let {
		eventId,
		scramble,
		open,
		ontoggle
	}: { eventId: string; scramble: string; open: boolean; ontoggle: (open: boolean) => void } =
		$props();

	// TNoodle's SVG, shown through an <img> data URL: it never becomes live DOM.
	let src = $state<string>();
	let failed = $state(false);

	$effect(() => {
		if (!open) return;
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

<details
	class="collapse-arrow collapse rounded-box border border-base-300 bg-base-100"
	{open}
	ontoggle={(e) => ontoggle(e.currentTarget.open)}
>
	<summary class="collapse-title min-h-0 py-3 text-sm font-medium">Scramble preview</summary>
	<div class="collapse-content">
		{#if failed}
			<p class="text-sm text-base-content/70">The preview could not load.</p>
		{:else if src}
			<img
				{src}
				alt="{eventLabel(eventId)} after this scramble"
				class="h-48 w-full object-contain"
				data-testid="scramble-image"
			/>
		{:else}
			<div class="h-48 w-full" role="status" aria-label="Drawing the scramble"></div>
		{/if}
	</div>
</details>
