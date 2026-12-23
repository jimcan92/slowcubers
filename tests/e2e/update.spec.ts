import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways } from './helpers.ts';

const notice = (page: Page) => page.getByTestId('update-notice');

/** The server has another version, and the user comes back to the app. */
async function release(page: Page) {
	await page.route('**/_app/version.json*', (r) => r.fulfill({ json: { version: 'newer' } }));
	await page.evaluate(() => dispatchEvent(new Event('focus')));
}

test('a new version is offered, never during a solve, and Update reloads', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: true, sound: false })
		)
	);
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(notice(page)).toHaveCount(0);

	await page.keyboard.press('Space');
	const pad = page.locator('[data-phase]');
	await expect(pad).toHaveAttribute('data-phase', 'inspecting');
	const checked = page.waitForResponse('**/_app/version.json*');
	await release(page);
	await checked;
	await expect(notice(page)).toBeAttached();
	await expect(notice(page)).toBeHidden();
	await page.keyboard.press('Escape');
	await expect(notice(page)).toBeVisible();
	await expectNoSideways(page);
	const shot = process.env.SHOT;
	if (shot) await page.screenshot({ path: `${shot}/update-${test.info().project.name}.png` });

	await page.unroute('**/_app/version.json*');
	await page.evaluate(() => ((window as unknown as { old: boolean }).old = true));
	await notice(page).getByRole('button', { name: 'Update' }).click();
	await page.waitForFunction(() => !('old' in window));
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(notice(page)).toHaveCount(0);
});

test('Later hides it', async ({ page }) => {
	await page.goto('/stats');
	await page.waitForLoadState('networkidle');
	await release(page);
	await notice(page).getByRole('button', { name: 'Later' }).click();
	await expect(notice(page)).toHaveCount(0);
});
