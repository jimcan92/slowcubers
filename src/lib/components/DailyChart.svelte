<script lang="ts">
	type Day = { day: string; open: number; new: number; solve: number; installed: number };

	/** Oldest first, a row for every day. */
	let { days }: { days: Day[] } = $props();

	const LINES = [
		{ key: 'open', label: 'Devices', cls: 'devices', dash: undefined },
		{ key: 'solve', label: 'Finished a solve', cls: 'solved', dash: '5 3' }
	] as const;

	let w = $state(0);
	let h = $state(0);
	let hover = $state<number>();

	const number = new Intl.NumberFormat('en');
	const dayFormat = new Intl.DateTimeFormat('en', {
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	});
	const name = (day: string) => dayFormat.format(new Date(day));

	/** Round steps from zero, at most four. */
	const ticks = $derived.by(() => {
		const max = Math.max(4, ...days.map((d) => Math.max(d.open, d.solve)));
		const size = 10 ** Math.floor(Math.log10(max / 4));
		const step = [1, 2, 5, 10].map((n) => n * size).find((s) => s * 4 >= max)!;
		return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
	});
	const top = $derived(ticks[ticks.length - 1]);

	// A mono character is 6.6px at 11px.
	const PAD = $derived({
		top: 8,
		right: 8,
		bottom: 24,
		left: 14 + Math.ceil(6.6 * number.format(top).length)
	});
	const last = $derived(days.length - 1);
	const x = (i: number) =>
		PAD.left + (i / Math.max(1, last)) * Math.max(0, w - PAD.left - PAD.right);
	const y = (v: number) => PAD.top + (1 - v / top) * Math.max(0, h - PAD.top - PAD.bottom);
	const path = (key: 'open' | 'solve') =>
		days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join('');

	function point(e: PointerEvent & { currentTarget: SVGSVGElement }) {
		const box = e.currentTarget.getBoundingClientRect();
		const t = (e.clientX - box.left - PAD.left) / Math.max(1, w - PAD.left - PAD.right);
		hover = Math.min(last, Math.max(0, Math.round(t * last)));
	}
</script>

<div class="flex flex-col gap-3">
	<figure class="flex min-w-0 flex-col gap-1">
		<figcaption class="flex flex-wrap gap-x-4 text-xs text-base-content/70">
			{#each LINES as l (l.key)}
				<span class="flex items-center gap-1.5">
					<svg width="18" height="8" aria-hidden="true">
						<line x2="18" y1="4" y2="4" stroke-width="2" stroke-dasharray={l.dash} class={l.cls} />
					</svg>{l.label}
				</span>
			{/each}
		</figcaption>
		<div class="relative h-56" bind:clientWidth={w} bind:clientHeight={h}>
			<svg
				width={w}
				height={h}
				class="block"
				role="img"
				aria-label="Devices of each day. The table below has the same numbers."
				onpointerdown={point}
				onpointermove={point}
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
						{number.format(t)}
					</text>
				{/each}
				{#each [0, Math.round(last / 2), last] as i, n (n)}
					<text
						x={x(i)}
						y={h - 6}
						text-anchor={(['start', 'middle', 'end'] as const)[n]}
						class="fill-base-content/70 font-mono text-[11px]"
					>
						{name(days[i].day)}
					</text>
				{/each}
				{#if hover !== undefined}
					<line
						x1={x(hover)}
						x2={x(hover)}
						y1={PAD.top}
						y2={h - PAD.bottom}
						class="stroke-base-content/40"
					/>
				{/if}
				{#each LINES as l (l.key)}
					<path
						d={path(l.key)}
						fill="none"
						stroke-width="2"
						stroke-linejoin="round"
						stroke-dasharray={l.dash}
						class={l.cls}
					/>
				{/each}
			</svg>
			{#if hover !== undefined}
				{@const d = days[hover]}
				<div
					class="pointer-events-none absolute top-2 z-10 rounded-box border border-base-300 bg-base-100 px-3 py-2 text-xs shadow-lg"
					style:left="{x(hover) > w / 2 ? undefined : x(hover) + 10}px"
					style:right="{x(hover) > w / 2 ? w - x(hover) + 10 : undefined}px"
					aria-hidden="true"
				>
					<p class="text-base-content/70">{name(d.day)}</p>
					{#each LINES as l (l.key)}
						<p><strong class="font-mono">{number.format(d[l.key])}</strong> {l.label}</p>
					{/each}
				</div>
			{/if}
		</div>
	</figure>
	<details class="collapse-arrow collapse border border-base-300 bg-base-100">
		<summary class="collapse-title">Each day as a table</summary>
		<!-- Focusable, so a keyboard can scroll it where it is wider than the screen. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="collapse-content overflow-x-auto"
			role="region"
			aria-label="Each day as a table"
			tabindex="0"
		>
			<table class="table table-sm" data-testid="daily-table">
				<thead>
					<tr>
						<th scope="col">Day</th>
						<th scope="col" class="text-right">Devices</th>
						<th scope="col" class="text-right">New</th>
						<th scope="col" class="text-right">Finished a solve</th>
						<th scope="col" class="text-right">Installed app</th>
					</tr>
				</thead>
				<tbody>
					{#each days.toReversed() as d (d.day)}
						<tr>
							<th scope="row" class="font-normal whitespace-nowrap">{name(d.day)}</th>
							{#each [d.open, d.new, d.solve, d.installed] as n, i (i)}
								<td class="text-right font-mono tabular-nums">{number.format(n)}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</div>

<style>
	.devices {
		stroke: var(--chart-1, var(--color-primary));
	}
	.solved {
		stroke: var(--chart-2, var(--color-secondary));
	}
</style>
