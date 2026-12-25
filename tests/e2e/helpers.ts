import { expect, type Page } from '@playwright/test';

export const panel = (page: Page) =>
	page.getByRole('complementary', { name: 'Session', exact: true });

export const isPhone = (page: Page) => page.viewportSize()!.width < 1024;

export const tabs = (page: Page) => page.getByRole('navigation', { name: 'Tabs' });

/** The item that holds the account pages: Me in the sidebar, or More at the bottom of phones. */
export const accountItem = (page: Page) =>
	isPhone(page)
		? tabs(page).getByRole('link', { name: /^More/ })
		: page.getByRole('navigation', { name: 'Sidebar' }).getByRole('link', { name: /^Me/ });

/** The link of a card on /more. The legal links below the cards have a "Privacy" too. */
export const moreRow = (page: Page, name: string) =>
	page.locator('main').getByRole('listitem').getByRole('link', { name, exact: true });

/** On the timer page: desktop shows the solves beside the timer; phones open them with a tab. */
export async function showSolves(page: Page) {
	// The page has no server render, so this also waits until the buttons work.
	await expect(page.getByLabel('Event', { exact: true })).toBeVisible({ timeout: 30_000 });
	if (isPhone(page) && !(await panel(page).isVisible())) {
		await tabs(page).getByRole('button', { name: 'Solves' }).click();
	}
	await expect(panel(page)).toBeVisible();
}

/** The scramble is also the button of its menu. */
export async function openScrambleMenu(page: Page) {
	await page.getByTestId('scramble').click();
	const menu = page.getByTestId('scramble-menu');
	await expect(menu).toBeVisible();
	return menu;
}

/** How far the page is wider than the screen, and the controls and texts that leave the screen. */
export async function expectNoSideways(page: Page) {
	const outside = await page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		const bad = [...document.querySelectorAll('main :is(input, select, button, a, span, p, label)')]
			.filter((el) => {
				const r = el.getBoundingClientRect();
				return (
					r.width > 0 && !el.closest('dialog, .sr-only') && (r.left < 0 || r.right > width + 1)
				);
			})
			.map((el) => `${el.tagName} ${el.textContent?.trim().slice(0, 40)}`);
		return { scroll: document.documentElement.scrollWidth - width, bad };
	});
	expect(outside).toEqual({ scroll: 0, bad: [] });
}

type At = { x: number; y: number };

/** One finger, as real touches: the browser makes the pointer events, scrolls and clicks itself. */
export async function drag(page: Page, from: At, to: At) {
	const cdp = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: At[]) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
	const steps = 8;
	await send('touchStart', [from]);
	for (let i = 1; i <= steps; i++) {
		const part = i / steps;
		await send('touchMove', [
			{ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }
		]);
	}
	await send('touchEnd', []);
	await cdp.detach();
}

/** Fingers as real touches. Call the result with where they all are now; without any, all lift. */
export async function hands(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	let down: (At & { id: number })[] = [];
	return async (...points: At[]) => {
		const next = points.map((p, id) => ({ ...p, id }));
		const more = next.length > down.length;
		await cdp.send('Input.dispatchTouchEvent', {
			type: more ? 'touchStart' : 'touchEnd',
			// The end takes the fingers that lift, or none for all.
			touchPoints: more ? next : next.length ? down.slice(next.length) : []
		});
		down = next;
	};
}

/** The timer ignores presses for this long after a stop. With a paused clock, let it pass. */
export const AFTER_STOP = 200;

/** The stickers of the cube on the page, and whether every face has one colour. */
export async function cubeState(page: Page) {
	const state = (await page.getByTestId('cube').getAttribute('data-state')) ?? '';
	return { state, solved: /^(.)\1{8}(.)\2{8}(.)\3{8}(.)\4{8}(.)\5{8}(.)\6{8}$/.test(state) };
}
