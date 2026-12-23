<script lang="ts">
	const COLORS = ['bg-success', 'bg-primary', 'bg-secondary', 'bg-accent'];
	const DOTS = 16;
</script>

<!-- Decoration for a PB: dots fly out once from the middle of whatever is around it. -->
<span
	class="burst pointer-events-none absolute top-1/2 left-1/2"
	aria-hidden="true"
	data-testid="pb-burst"
>
	{#each { length: DOTS }, i (i)}
		<span
			class={['dot absolute -top-1 -left-1 size-2 rounded-full', COLORS[i % COLORS.length]]}
			style:--angle="{(i * 360) / DOTS}deg"
			style:--far={i % 2 ? '8rem' : '5.5rem'}
		></span>
	{/each}
</span>

<style>
	.dot {
		animation: fly 900ms ease-out both;
	}
	@keyframes fly {
		from {
			transform: rotate(var(--angle)) translateX(2rem);
		}
		to {
			opacity: 0;
			transform: rotate(var(--angle)) translateX(var(--far)) scale(0.4);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.burst {
			display: none;
		}
	}
</style>
