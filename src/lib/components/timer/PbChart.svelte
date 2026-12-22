<script lang="ts">
	import type { PbKind, PbPoint } from '#lib/timer/stats.ts';

	let { points, format }: { points: PbPoint[]; format: (v: number) => string } = $props();

	// Times from 10 minutes need more room; a mono character is 6.6px at 11px.
	const PAD = $derived.by(() => ({
		top: 8,
		right: 8,
		bottom: 24,
		left: Math.max(48, 10 + Math.ceil(6.6 * Math.max(...ticks.map((t) => format(t).length))))
	}));

	// Drawn at its real size, so the text stays readable at any width.
	let w = $state(0);
	let h = $state(0);

	const KINDS: { kind: PbKind; label: string; cls: string; dash?: string }[] = [
		{ kind: 'single', label: 'Single', cls: 'stroke-primary' },
		{ kind: 'ao5', label: 'Ao5', cls: 'stroke-secondary', dash: '6 4' },
		{ kind: 'ao12', label: 'Ao12', cls: 'stroke-accent', dash: '2 4' }
	];

	const maxIndex = $derived(Math.max(1, ...points.map((p) => p.index)));
	const minV = $derived(Math.min(...points.map((p) => p.value)));
	const maxV = $derived(Math.max(...points.map((p) => p.value)));
	const span = $derived(Math.max(1, maxV - minV));

	const x = (i: number) => PAD.left + (i / maxIndex) * Math.max(0, w - PAD.left - PAD.right);
	const y = (v: number) => PAD.top + ((maxV - v) / span) * Math.max(0, h - PAD.top - PAD.bottom);

	const series = $derived(
		KINDS.map((k) => {
			const pts = points.filter((p) => p.kind === k.kind);
			// A record holds until beaten: draw steps out to the last solve.
			let d = '';
			pts.forEach((p, n) => {
				d += n === 0 ? `M${x(p.index)},${y(p.value)}` : `H${x(p.index)}V${y(p.value)}`;
			});
			if (pts.length) d += `H${x(maxIndex)}`;
			return { ...k, pts, d };
		}).filter((s) => s.pts.length)
	);

	const ticks = $derived([maxV, (maxV + minV) / 2, minV]);
	const kindLabel = (k: PbKind) => KINDS.find((x) => x.kind === k)?.label ?? k;
</script>

<div class="flex flex-col gap-3">
	<figure class="flex min-w-0 flex-col">
		<figcaption class="flex flex-wrap gap-x-4 pl-12 text-xs text-base-content/70">
			{#each series as s (s.kind)}
				<span class="flex items-center gap-1.5">
					<svg width="24" height="8" aria-hidden="true">
						<line
							x1="0"
							x2="24"
							y1="4"
							y2="4"
							stroke-width="2"
							stroke-dasharray={s.dash}
							class={s.cls}
						/>
					</svg>
					{s.label}
				</span>
			{/each}
		</figcaption>
		<div class="h-44" bind:clientWidth={w} bind:clientHeight={h}>
			<svg width={w} height={h} class="block" role="img" aria-labelledby="pb-chart-title">
				<title id="pb-chart-title">Personal best history. The table below has the same data.</title>
				{#each ticks as t, i (i)}
					<line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} class="stroke-base-300" />
					<text
						x={PAD.left - 6}
						y={y(t) + 4}
						text-anchor="end"
						class="fill-base-content/70 font-mono text-[11px]"
					>
						{format(t)}
					</text>
				{/each}
				<text x={PAD.left} y={h - 8} class="fill-base-content/70 font-mono text-[11px]">
					Solve 1
				</text>
				<text
					x={w - PAD.right}
					y={h - 8}
					text-anchor="end"
					class="fill-base-content/70 font-mono text-[11px]"
				>
					Solve {maxIndex + 1}
				</text>
				{#each series as s (s.kind)}
					<path d={s.d} fill="none" stroke-width="2" stroke-dasharray={s.dash} class={s.cls} />
					{#each s.pts as p (p.index)}
						<circle
							cx={x(p.index)}
							cy={y(p.value)}
							r="3.5"
							class={['fill-base-100', s.cls]}
							stroke-width="2"
						/>
					{/each}
				{/each}
			</svg>
		</div>
	</figure>
	<details class="collapse-arrow collapse border border-base-300 bg-base-100">
		<summary class="collapse-title">PB history as a table</summary>
		<div class="collapse-content overflow-x-auto">
			<table class="table table-sm" data-testid="pb-table">
				<thead>
					<tr><th scope="col">Solve</th><th scope="col">Record</th><th scope="col">Result</th></tr>
				</thead>
				<tbody>
					{#each points as p (p.kind + p.index)}
						<tr>
							<td>{p.index + 1}</td>
							<td>{kindLabel(p.kind)}</td>
							<td class="font-mono tabular-nums">{format(p.value)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</div>
