import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import ScramblePreview from './ScramblePreview.svelte';

const draw = vi.hoisted(() => vi.fn<(eventId: string, scramble: string) => Promise<string>>());
vi.mock('#lib/timer/scrambler.ts', () => ({ drawScramble: draw }));

const SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5" fill="#fff"/></svg>';

function setup(props: Partial<{ eventId: string; scramble: string; open: boolean }> = {}) {
	const ontoggle = vi.fn();
	const r = render(ScramblePreview, {
		props: { eventId: 'pyram', scramble: "U L R' B", open: true, ontoggle, ...props }
	});
	return { ...r, ontoggle };
}

beforeEach(() => {
	draw.mockReset();
});
afterEach(cleanup);

describe('ScramblePreview', () => {
	it('draws the scramble as an <img> data URL with an alt text', async () => {
		draw.mockResolvedValue(SVG);
		setup();
		const img = await screen.findByTestId('scramble-image');
		expect(draw).toHaveBeenCalledWith('pyram', "U L R' B");
		expect(img.tagName).toBe('IMG');
		expect(img.getAttribute('alt')).toBe('Pyraminx after this scramble');
		const src = img.getAttribute('src')!;
		expect(src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
		expect(decodeURIComponent(src.split(',')[1])).toBe(SVG);
		// The SVG never becomes live DOM.
		expect(document.querySelector('svg')).toBeNull();
	});

	it('does not draw while closed', () => {
		setup({ open: false });
		expect(draw).not.toHaveBeenCalled();
		expect(screen.queryByTestId('scramble-image')).toBeNull();
	});

	it('shows the failed state when drawing fails', async () => {
		draw.mockRejectedValue(new Error('Invalid scramble'));
		setup();
		expect(await screen.findByText('The preview could not load.')).toBeTruthy();
		expect(screen.queryByTestId('scramble-image')).toBeNull();
	});

	it('redraws for a new scramble and ignores a stale reply', async () => {
		let first!: (svg: string) => void;
		draw.mockImplementationOnce(() => new Promise((r) => (first = r)));
		draw.mockResolvedValueOnce(SVG.replace('#fff', '#000'));
		const { rerender } = setup();
		await rerender({ scramble: 'R U' });
		expect(draw).toHaveBeenLastCalledWith('pyram', 'R U');
		const img = await screen.findByTestId('scramble-image');
		await waitFor(() => expect(decodeURIComponent(img.getAttribute('src')!)).toContain('#000'));
		first(SVG);
		await new Promise((r) => setTimeout(r, 0));
		expect(decodeURIComponent(screen.getByTestId('scramble-image').getAttribute('src')!)).toContain(
			'#000'
		);
	});

	it('reports toggles', async () => {
		const { ontoggle, container } = setup({ open: false });
		const details = container.querySelector('details')!;
		details.open = true;
		details.dispatchEvent(new Event('toggle'));
		expect(ontoggle).toHaveBeenCalledWith(true);
	});
});
