import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import Modal from './Modal.svelte';

let resized: () => void;
let height = 0;
beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				resized = callback;
			}
			observe() {}
			disconnect() {}
		}
	);
	// Nothing has a size here.
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
	vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

async function open(html: string) {
	render(Modal, {
		open: true,
		title: 'T perm',
		children: createRawSnippet(() => ({ render: () => html }))
	});
	await tick();
}
const scroller = () => screen.queryByRole('group', { name: 'T perm' });

describe('Modal', () => {
	it('lets the keyboard scroll content that has nothing to focus', async () => {
		height = 300;
		await open('<p>Long text</p>');
		expect(scroller()?.tabIndex).toBe(0);
		// Close still comes first, so it gets the focus when the dialog opens.
		expect(document.querySelector('dialog [tabindex="0"], dialog button')).toBe(
			screen.getByRole('button', { name: 'Close' })
		);
	});

	it('adds no stop for content that fits, until it grows', async () => {
		height = 100;
		await open('<p>Text</p>');
		expect(scroller()).toBeNull();
		height = 300;
		resized();
		await tick();
		expect(scroller()).toBeTruthy();
	});

	it('adds no stop when a control inside already leads there', async () => {
		height = 300;
		await open('<p>Long text <button>More</button></p>');
		expect(scroller()).toBeNull();
	});
});
