<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import Moves from './Moves.svelte';
	import ScramblePreview from './ScramblePreview.svelte';

	let {
		open = $bindable(false),
		eventId,
		scramble
	}: { open?: boolean; eventId: string; scramble: string } = $props();
</script>

<Modal bind:open title="Scramble" wide>
	<!-- Big-cube and Megaminx scrambles are long: smaller, so the drawing still shows. -->
	<p
		class={[
			'font-mono break-words',
			scramble.length > 90
				? 'text-base sm:text-xl'
				: 'text-2xl leading-relaxed sm:text-4xl sm:leading-relaxed'
		]}
	>
		<Moves {scramble} />
	</p>
	<ScramblePreview {eventId} {scramble} class="mt-4 h-[45dvh]" />
</Modal>
