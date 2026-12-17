<script lang="ts">
	import ComingSoon from '#lib/components/ComingSoon.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
</script>

<ComingSoon
	title="Your profile"
	intro="Sign in to keep your solves across devices, set your region, city and school for the leaderboards, and link your WCA ID so your official results show beside your practice times."
>
	<Card.Root class="max-w-md">
		<Card.Header>
			<Card.Title>WCA ID</Card.Title>
			<Card.Description>Linking uses your WCA account, so only you can claim your ID.</Card.Description>
		</Card.Header>
		<Card.Content>
			<Field.Group>
				<Field.Field data-disabled>
					<Field.Label for="wca">WCA ID</Field.Label>
					<Input id="wca" class="font-mono uppercase" placeholder="2019CANT01" disabled />
					<Field.Description>
						Find yours on
						<a href="https://www.worldcubeassociation.org/persons" rel="noopener">worldcubeassociation.org</a>.
					</Field.Description>
				</Field.Field>
			</Field.Group>
		</Card.Content>
	</Card.Root>
</ComingSoon>
