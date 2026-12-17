<script lang="ts">
	import { page } from '$app/state';
</script>

<section class="hero py-16">
	<div class="hero-content flex-col text-center">
		<h1 class="text-5xl font-bold">{page.status}</h1>
		<p class="text-base-content/70">{page.error?.message}</p>
		<a href="/" class="btn btn-primary">Back home</a>
	</div>
</section>
