<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
</script>

<Empty.Root>
	<Empty.Header>
		<Empty.Title class="text-5xl">{page.status}</Empty.Title>
		<Empty.Description>{page.error?.message}</Empty.Description>
	</Empty.Header>
	<Empty.Content><Button href="/">Back home</Button></Empty.Content>
</Empty.Root>
