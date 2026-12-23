import { tick } from 'svelte';
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import RecordVideo from './RecordVideo.svelte';

afterEach(cleanup);

it('has the YouTube frame only while open', async () => {
	const props = { title: '3x3x3 Cube single', youtubeId: 'dQw4w9WgXcQ' };
	const { container, rerender } = render(RecordVideo, { ...props, open: false });
	expect(container.querySelector('iframe')).toBeNull();

	await rerender({ ...props, open: true });
	const frame = container.querySelector('iframe')!;
	expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
	expect(frame.title).toBe('Video: 3x3x3 Cube single');
	expect(
		screen.getByRole('link', { name: 'Open on YouTube', hidden: true }).getAttribute('href')
	).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

	screen.getByRole('button', { name: 'Close', hidden: true }).click();
	await tick();
	expect(container.querySelector('iframe')).toBeNull();
});
