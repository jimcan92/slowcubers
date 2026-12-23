<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { Busy } from '#lib/states/busy.svelte.ts';

	let { data, form } = $props();
	const busy = new Busy();
</script>

<svelte:head><title>Add a friend · SlowCubers</title></svelte:head>

<section class="mx-auto flex max-w-md flex-col gap-5 lg:py-4">
	<PageTitle />
	<div class="card border border-base-300 bg-base-100">
		<div class="card-body gap-3">
			<div>
				<h2 class="card-title break-words" data-testid="link-owner">{data.owner.displayName}</h2>
				<p class="text-base-content/70">@{data.owner.handle}</p>
			</div>
			{#if data.self}
				<p>This is your own friend link. Send it to someone you know.</p>
			{:else if form && 'message' in form}
				<div role="status" class="alert alert-success"><span>{form.message}</span></div>
			{:else}
				<p>Do you know this person? Friends see only what each of you chooses to share.</p>
				{#if form && 'error' in form}
					<div role="alert" class="alert alert-error"><span>{form.error}</span></div>
				{/if}
				<form method="POST" class="card-actions justify-end" use:enhance={busy.submit('send')}>
					<button class="btn btn-primary" aria-busy={!!busy.current}>
						{#if busy.current}<span class="loading loading-sm loading-spinner"></span>{/if}
						Send friend request
					</button>
				</form>
			{/if}
		</div>
	</div>
	<a class="link" href={resolve('/friends')}>Go to my friends</a>
</section>
