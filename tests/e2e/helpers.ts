import { expect, type Page } from '@playwright/test';

export const panel = (page: Page) =>
	page.getByRole('complementary', { name: 'Session', exact: true });

export const isPhone = (page: Page) => page.viewportSize()!.width < 1024;

export const tabs = (page: Page) => page.getByRole('navigation', { name: 'Tabs' });

/** On the timer page: desktop shows the solves beside the timer; phones open them with a tab. */
export async function showSolves(page: Page) {
	// The page has no server render, so this also waits until the buttons work.
	await expect(page.getByLabel('Event', { exact: true })).toBeVisible({ timeout: 30_000 });
	if (isPhone(page) && !(await panel(page).isVisible())) {
		await tabs(page).getByRole('button', { name: 'Solves' }).click();
	}
	await expect(panel(page)).toBeVisible();
}
