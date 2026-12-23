<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import Modal from '#lib/components/Modal.svelte';
	import { pwa } from '#lib/states/pwa.svelte.ts';
	import { copyText } from '#lib/states/solve-actions.ts';

	let { loggedIn = false }: { loggedIn?: boolean } = $props();

	const STEPS = {
		ios: [
			'Tap the Share button: a square with an arrow up. In Safari it may be behind the ••• button.',
			'Scroll down and tap Add to Home Screen.',
			'Tap Add. SlowCubers is now with your other apps.'
		],
		menu: [
			'Tap the ⋮ button of the browser.',
			'Tap Add to Home screen, or Install app.',
			'Confirm. SlowCubers is now with your other apps.'
		],
		'in-app': [
			'You opened SlowCubers inside another app, which cannot install it. Tap the ••• or ⋮ button of this window.',
			'Tap Open in browser. Or copy the link and paste it in Chrome or Safari.',
			'There, tap Install app again.'
		]
	};
	const steps = $derived(pwa.install && pwa.install !== 'prompt' ? STEPS[pwa.install] : undefined);
</script>

<Modal bind:open={pwa.dialog} title="Install SlowCubers">
	<div class="flex flex-col gap-4">
		<p>
			Open the timer from your home screen, in full screen, even without internet. It is free and
			needs no app store.
		</p>
		{#if steps}
			<ol class="flex list-decimal flex-col gap-2 pl-5">
				{#each steps as step (step)}<li>{step}</li>{/each}
			</ol>
			{#if pwa.install === 'in-app'}
				<button
					type="button"
					class="btn self-start"
					onclick={() => copyText(`${location.origin}/`)}
				>
					<CopyIcon class="size-4" aria-hidden="true" />Copy link
				</button>
			{/if}
			{#if pwa.install === 'menu'}
				<p class="text-sm text-base-content/70">
					Does the menu say Open SlowCubers? Then the app is still on your phone: removing the icon
					does not uninstall it. Find it in your list of apps, or uninstall it there first.
				</p>
			{/if}
			{#if !loggedIn && pwa.install !== 'menu'}
				<p class="text-sm text-base-content/70">
					Solves you made here without an account stay in this browser. Log in first to have them in
					the app too.
				</p>
			{/if}
		{/if}
	</div>
	{#snippet actions()}
		{#if !pwa.hidden}
			<button type="button" class="btn btn-ghost" onclick={() => pwa.hide()}>
				Don't show again
			</button>
		{/if}
		{#if pwa.install === 'prompt'}
			<button type="button" class="btn btn-primary" onclick={() => pwa.prompt()}>
				<DownloadIcon class="size-4" aria-hidden="true" />Install
			</button>
		{:else}
			<button type="button" class="btn btn-primary" onclick={() => (pwa.dialog = false)}>
				Done
			</button>
		{/if}
	{/snippet}
</Modal>
