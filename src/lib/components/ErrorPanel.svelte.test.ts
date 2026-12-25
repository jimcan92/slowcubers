import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import ErrorPanel from './ErrorPanel.svelte';

afterEach(cleanup);

it.each([
	[404, false],
	[500, true]
])('status %i: Try again is offered: %s', (status, offered) => {
	render(ErrorPanel, { status, message: 'Something' });
	expect(!!screen.queryByRole('button', { name: 'Try again' })).toBe(offered);
	expect(screen.getByRole('link', { name: 'Go to the timer' })).toBeTruthy();
});
