<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import Moves from './Moves.svelte';

	let { open = $bindable(false), scramble }: { open?: boolean; scramble: string } = $props();
</script>

<Modal bind:open title="Scramble" wide>
	<p class="font-mono text-2xl leading-relaxed break-words sm:text-4xl sm:leading-relaxed">
		<Moves {scramble} />
	</p>
</Modal>
