<script lang="ts">
	import { LEGAL_LINKS } from './nav.ts';
</script>

<nav
	aria-label="Legal"
	class="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-base-content/70"
>
	{#each LEGAL_LINKS as link (link.href)}
		<a class="link link-hover" href={link.href}>{link.label}</a>
	{/each}
	<a class="link link-hover" href="https://github.com/jimcan92/slowcubers" rel="noopener">
		Source code (AGPL-3.0)
	</a>
</nav>
