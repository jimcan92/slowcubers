<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	const until = $derived(
		data.purgeAfter
			? new Date(data.purgeAfter).toLocaleDateString(undefined, { dateStyle: 'long' })
			: null
	);
</script>

<svelte:head><title>Restore your account · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-md flex-col gap-5 py-4">
	<div>
		<h1 class="text-2xl font-bold">Your account is being deleted</h1>
		<p class="mt-1 text-base-content/70">
			You asked to delete @{data.handle}.
			{#if data.canRestore && until}
				Everything is erased on {until} unless you restore it.
			{/if}
		</p>
	</div>
	{#if form?.error}
		<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
	{/if}
	<div class="flex flex-col gap-3">
		{#if data.canRestore}
			<form method="POST" action="?/restore" use:enhance>
				<button class="btn w-full btn-primary">Restore my account</button>
			</form>
			<p class="text-sm text-base-content/70">
				Your listings stay hidden and your WCA ID must be claimed again after restoring.
			</p>
		{/if}
		<form method="POST" action="?/keep" use:enhance>
			<button class="btn w-full btn-outline">Keep it deleted and log out</button>
		</form>
	</div>
</section>
