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

/** A row of /more, the page behind the last tab of phones. */
export const moreRow = (page: Page, name: string) =>
	page.locator('main').getByRole('link', { name, exact: true });

/** On the timer page: desktop shows the solves beside the timer; phones open them with a tab. */
export async function showSolves(page: Page) {
	// The page has no server render, so this also waits until the buttons work.
	await expect(page.getByLabel('Event', { exact: true })).toBeVisible({ timeout: 30_000 });
	if (isPhone(page) && !(await panel(page).isVisible())) {
		await tabs(page).getByRole('button', { name: 'Solves' }).click();
	}
	await expect(panel(page)).toBeVisible();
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
