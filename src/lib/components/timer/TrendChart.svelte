<script lang="ts">
	import type { Snippet } from 'svelte';
	import { pbHistory, type PbKind, type Result, type SessionStats } from '#lib/timer/stats.ts';

	let {
		results,
		series,
		format,
		link
	}: {
		/** Oldest first. */
		results: Result[];
		series: SessionStats['series'];
		format: (v: Result | undefined) => string;
		/** Shown at the end of the legend row. */
		link?: Snippet;
	} = $props();

	const WINDOW = 100;
	// Times from 10 minutes need more room; a mono character is 6.6px at 11px.
	const PAD = $derived.by(() => ({
		top: 8,
		right: 8,
		bottom: 8,
		left: Math.max(48, 10 + Math.ceil(6.6 * Math.max(...ticks.map((t) => format(t).length))))
	}));

	let w = $state(0);
	let h = $state(0);
	let hover = $state<number>();

	const from = $derived(Math.max(0, results.length - WINDOW));
	const count = $derived(results.length - from);
	const singles = $derived(results.slice(from));
	const lines = $derived([
		{ kind: 'ao5', label: 'Ao5', cls: 'avg-5', dash: undefined, values: series.ao5.slice(from) },
		{ kind: 'ao12', label: 'Ao12', cls: 'avg-12', dash: '5 3', values: series.ao12.slice(from) }
	] as const);
	/** Records set within the window: each beat everything before it in the session. */
	const pbs = $derived(pbHistory(results, series).filter((p) => p.index >= from));
	const isPb = (i: number, kind: PbKind) =>
		pbs.some((p) => p.index === from + i && p.kind === kind);
	const range = $derived.by(() => {
		const sorted = singles.filter((r): r is number => r !== null).sort((a, b) => a - b);
		if (!sorted.length) return { min: 0, max: 1 };
		// One disaster or accidental stop must not flatten the rest: cut the axis around the median.
		const median = sorted[sorted.length >> 1];
		const top = Math.min(sorted[sorted.length - 1], median * 2.5);
		const bottom = Math.max(sorted[0], median / 2.5);
		const pad = Math.max(100, (top - bottom) * 0.08);
		return { min: Math.max(0, bottom - pad), max: top + pad };
	});

	const x = (i: number) =>
		PAD.left + (count < 2 ? 0.5 : i / (count - 1)) * Math.max(0, w - PAD.left - PAD.right);
	const y = (v: number) =>
		PAD.top +
		((range.max - Math.max(range.min, Math.min(v, range.max))) / (range.max - range.min)) *
			Math.max(0, h - PAD.top - PAD.bottom);

	function path(values: (Result | undefined)[]): string {
		let d = '';
		let pen = false;
		values.forEach((v, i) => {
			if (typeof v !== 'number') {
				pen = false;
				return;
			}
			d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
			pen = true;
		});
		return d;
	}

	const ticks = $derived([
		range.min + (range.max - range.min) * 0.1,
		(range.min + range.max) / 2,
		range.max - (range.max - range.min) * 0.1
	]);

	function onpointermove(e: PointerEvent & { currentTarget: SVGSVGElement }) {
		const box = e.currentTarget.getBoundingClientRect();
		const t = (e.clientX - box.left - PAD.left) / Math.max(1, w - PAD.left - PAD.right);
		hover = Math.min(count - 1, Math.max(0, Math.round(t * (count - 1))));
	}
</script>

{#snippet pb(i: number, kind: PbKind)}
	{#if isPb(i, kind)}<span class="badge badge-success badge-xs">PB</span>{/if}
{/snippet}

<figure class="flex h-full min-w-0 flex-col" data-testid="trend">
	<figcaption class="flex flex-wrap gap-x-4 pl-12 text-xs text-base-content/70">
		<span class="mr-auto">Last {count} {count === 1 ? 'solve' : 'solves'}</span>
		<span class="flex items-center gap-1.5">
			<svg width="8" height="8" aria-hidden="true">
				<circle cx="4" cy="4" r="2.5" class="single" />
			</svg>Single
		</span>
		<span class="flex items-center gap-1.5">
			<svg width="8" height="8" aria-hidden="true">
				<circle cx="4" cy="4" r="4" class="fill-success" />
			</svg>PB
		</span>
		{#each lines as l (l.label)}
			<span class="flex items-center gap-1.5">
				<svg width="18" height="8" aria-hidden="true">
					<line x2="18" y1="4" y2="4" stroke-width="2" stroke-dasharray={l.dash} class={l.cls} />
				</svg>{l.label}
			</span>
		{/each}
		{@render link?.()}
	</figcaption>
	<div class="relative min-h-0 flex-1" bind:clientWidth={w} bind:clientHeight={h}>
		<svg
			width={w}
			height={h}
			class="block"
			role="img"
			aria-label="Trend of the last {count} solves. The solve list has the same numbers."
			{onpointermove}
			onpointerleave={() => (hover = undefined)}
		>
			{#each ticks as t (t)}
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
			{#each singles as r, i (from + i)}
				{#if r !== null}<circle cx={x(i)} cy={y(r)} r="2" class="single" />{/if}
			{/each}
			{#each lines as l (l.label)}
				<path
					d={path(l.values)}
					fill="none"
					stroke-width="2"
					stroke-linejoin="round"
					stroke-dasharray={l.dash}
					class={l.cls}
				/>
			{/each}
			<!-- PBs on top: averages as rings in their line's colour, singles as solid dots. -->
			{#each lines as l (l.label)}
				{#each pbs.filter((p) => p.kind === l.kind) as p (p.index)}
					<circle
						cx={x(p.index - from)}
						cy={y(p.value)}
						r="3.5"
						stroke-width="2"
						class={['fill-base-100', l.cls]}
						data-pb={l.kind}
					/>
				{/each}
			{/each}
			{#each pbs.filter((p) => p.kind === 'single') as p (p.index)}
				<circle
					cx={x(p.index - from)}
					cy={y(p.value)}
					r="4"
					class="fill-success"
					data-pb="single"
				/>
			{/each}
			{#if hover !== undefined && hover < count}
				<line x1={x(hover)} x2={x(hover)} y1="0" y2={h} class="stroke-base-content/40" />
			{/if}
		</svg>
		{#if hover !== undefined && hover < count}
			<div
				class="pointer-events-none absolute top-2 z-10 rounded-box border border-base-300 bg-base-100 px-3 py-2 text-xs shadow-lg"
				style:left="{Math.min(Math.max(0, x(hover) + 10), Math.max(0, w - 140))}px"
				aria-hidden="true"
			>
				<p class="text-base-content/70">Solve {from + hover + 1}</p>
				<p>
					<strong class="font-mono">{format(singles[hover])}</strong> Single
					{@render pb(hover, 'single')}
				</p>
				{#each lines as l (l.label)}
					<p>
						<strong class="font-mono">{format(l.values[hover])}</strong>
						{l.label}
						{@render pb(hover, l.kind)}
					</p>
				{/each}
			</div>
		{/if}
	</div>
</figure>

<style>
	.single {
		fill: color-mix(in oklab, var(--color-base-content) 45%, transparent);
	}
	.avg-5 {
		stroke: var(--chart-1, var(--color-primary));
	}
	.avg-12 {
		stroke: var(--chart-2, var(--color-secondary));
	}
</style>
