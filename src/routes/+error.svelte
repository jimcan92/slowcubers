<script lang="ts">
	import { page } from '$app/state';
</script>

<section class="py-16 text-center">
	<h1 class="text-5xl font-bold">{page.status}</h1>
	<p class="muted mt-2">{page.error?.message}</p>
	<a href="/" class="btn-primary mt-6">Back home</a>
</section>
