<script lang="ts">
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import Modal from './Modal.svelte';

	let {
		open = $bindable(false),
		title,
		youtubeId
	}: { open?: boolean; title: string; youtubeId: string } = $props();
</script>

<!-- Modal renders its content only while open: YouTube loads on the click, and closing stops it. -->
<Modal bind:open {title} wide>
	<div class="flex flex-col items-start gap-3">
		<iframe
			class="aspect-video w-full rounded-box"
			src="https://www.youtube-nocookie.com/embed/{youtubeId}"
			title="Video: {title}"
			allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
			referrerpolicy="strict-origin-when-cross-origin"
		></iframe>
		<a
			class="link"
			href="https://www.youtube.com/watch?v={youtubeId}"
			target="_blank"
			rel="noopener noreferrer"
		>
			Open on YouTube<ExternalLinkIcon class="ml-1 inline size-3" aria-hidden="true" />
		</a>
	</div>
</Modal>
