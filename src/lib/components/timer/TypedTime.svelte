<script lang="ts">
	import type { Penalty } from '#lib/timer/machine.ts';
	import {
		formatResult,
		parseTypedTime,
		PB_LABEL,
		type Beaten,
		type PbKind
	} from '#lib/timer/stats.ts';

	let {
		disabled = false,
		stoppedText,
		records,
		onsave
	}: {
		/** True until a scramble is shown. */
		disabled?: boolean;
		/** The time typed last, with its penalty. */
		stoppedText?: string;
		/** Records that time beat. */
		records?: Beaten;
		/** False when it could not be saved. */
		onsave: (timeMs: number, penalty: Penalty) => Promise<boolean>;
	} = $props();

	const id = $props.id();
	let input = $state<HTMLInputElement>();
	let text = $state('');
	let error = $state('');

	const read = $derived(parseTypedTime(text));

	async function save(timeMs: number, penalty: Penalty) {
		const typed = text;
		error = '';
		text = '';
		// Right away: phones keep their keypad open only during the tap.
		input?.focus();
		// It must not be lost, unless the next one is being typed already.
		if (!(await onsave(timeMs, penalty)) && !text) text = typed;
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (disabled) return;
		if (read === null) {
			error = 'Enter a time like 12.34, 1234 or 1:05.43.';
			input?.focus();
			return;
		}
		void save(read, 'none');
	}

	const names = (kinds: PbKind[] = [], sep = ' · ') => kinds.map((k) => PB_LABEL[k]).join(sep);
	const pbText = $derived(names(records?.pbs));
	const sessionText = $derived(names(records?.session));
</script>

<form
	class="flex flex-col items-center gap-2 lg:gap-4"
	aria-label="Type your time"
	onsubmit={submit}
	novalidate
>
	<!-- A fixed height, so the field stays put after the first time. -->
	<p
		class={[
			'h-9 font-mono text-4xl leading-none font-bold tabular-nums lg:h-18 lg:text-7xl',
			pbText ? 'text-success' : sessionText && 'text-info'
		]}
		aria-live="polite"
		data-testid="typed-time"
	>
		{stoppedText ?? ''}
	</p>
	<div class="flex items-end justify-center gap-2">
		<label class="floating-label">
			<span>Time</span>
			<input
				bind:this={input}
				bind:value={text}
				class={['input w-32 font-mono', error && 'input-error']}
				inputmode="decimal"
				autocomplete="off"
				enterkeyhint="done"
				placeholder="Time"
				oninput={() => (error = '')}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby="{id}-hint"
			/>
		</label>
		<button class="btn btn-primary" type="submit" {disabled}>Save</button>
		<!-- A time in the field is kept with it, in case the DNF is taken back. -->
		<button class="btn btn-ghost" type="button" {disabled} onclick={() => save(read ?? 0, 'dnf')}>
			DNF
		</button>
	</div>
	<div id="{id}-hint" class="min-h-6 text-center text-sm" data-testid="typed-hint">
		{#if error}
			<p class="text-error" role="alert">{error}</p>
		{:else if read !== null}
			<p>
				Time: <span class="font-mono">{formatResult(read)}</span>
				{#if disabled}· waiting for the scramble…{/if}
			</p>
		{:else if !text && (pbText || sessionText)}
			<p class="flex justify-center gap-1 whitespace-nowrap" data-testid="records">
				{#if pbText}<span class="badge badge-success">PB {pbText}</span>{/if}
				{#if sessionText}
					<span class="badge badge-soft text-info badge-info">Session best {sessionText}</span>
				{/if}
			</p>
		{:else}
			<p class="text-base-content/70">1234 is 12.34, and 10543 is 1:05.43.</p>
		{/if}
	</div>
</form>
<p class="sr-only" aria-live="polite">
	{[
		pbText && `New PB: ${names(records?.pbs, ', ')}`,
		sessionText && `Session best: ${names(records?.session, ', ')}`
	]
		.filter(Boolean)
		.join('. ')}
</p>
