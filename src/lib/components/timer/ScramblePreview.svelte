<script lang="ts">
	import { puzzleOf } from '#lib/timer/events.ts';

	let {
		eventId,
		scramble,
		open,
		ontoggle
	}: { eventId: string; scramble: string; open: boolean; ontoggle: (open: boolean) => void } =
		$props();

	let host = $state<HTMLDivElement>();
	let failed = $state(false);
	let player: (HTMLElement & { alg: string; puzzle: string }) | undefined;

	$effect(() => {
		if (!open || !host) return;
		const target = host;
		const puzzle = puzzleOf(eventId);
		const alg = scramble;
		let alive = true;
		import('cubing/twisty')
			.then(({ TwistyPlayer }) => {
				if (!alive) return;
				if (!player) {
					player = new TwistyPlayer({
						background: 'none',
						controlPanel: 'none',
						hintFacelets: 'none',
						visualization: '2D'
					}) as unknown as typeof player;
					player!.style.width = '100%';
					player!.style.height = '12rem';
					target.replaceChildren(player!);
				}
				player!.puzzle = puzzle;
				player!.alg = alg;
			})
			.catch(() => (failed = true));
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
		{/if}
		<div bind:this={host} aria-hidden="true"></div>
	</div>
</details>
