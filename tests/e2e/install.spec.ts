import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone, tabs } from './helpers.ts';

const button = (page: Page) => page.getByRole('button', { name: 'Install app' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Install SlowCubers' });

async function open(page: Page) {
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
}

/** What Chrome sends when the app can be installed. */
async function offer(page: Page) {
	await page.evaluate(() => {
		const w = window as unknown as { prompted: number };
		w.prompted = 0;
		const prompt = async () => void w.prompted++;
		dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
	});
}

test('Install app explains, then asks the browser', async ({ page }) => {
	test.skip(test.info().project.name === 'iphone14', 'iPhones have no prompt');
	await open(page);
	// Android offers the steps before Chrome says anything; a desktop has none.
	await expect(button(page)).toHaveCount(isPhone(page) ? 1 : 0);
	await offer(page);
	await button(page).click();
	await expect(dialog(page)).toBeVisible();
	await dialog(page).getByRole('button', { name: 'Install', exact: true }).click();
	await expect(dialog(page)).toBeHidden();
	expect(await page.evaluate(() => (window as unknown as { prompted: number }).prompted)).toBe(1);
	await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
	await expect(button(page)).toHaveCount(0);
});

test('Android gets the steps while Chrome does not offer to install', async ({ page }) => {
	test.skip(test.info().project.name !== 'pixel7', 'Android only');
	await open(page);
	await button(page).click();
	await expect(dialog(page).getByRole('listitem')).toHaveCount(3);
	await expect(dialog(page)).toContainText('Open SlowCubers');
	await expect(dialog(page).getByRole('button', { name: 'Install', exact: true })).toHaveCount(0);
	await expectNoSideways(page);
	await dialog(page).getByRole('button', { name: 'Done' }).click();
	await tabs(page).getByRole('link', { name: 'Stats' }).click();
	await expect(button(page)).toBeVisible();
});

test('an iPhone gets the steps on the timer and other pages, until hidden', async ({ page }) => {
	test.skip(test.info().project.name !== 'iphone14', 'iPhone only');
	await open(page);
	const pad = page.locator('[data-phase]');
	const before = (await pad.boundingBox())!;
	await button(page).click();
	await expect(dialog(page).getByRole('listitem')).toHaveCount(3);
	await expectNoSideways(page);
	await dialog(page).getByRole('button', { name: 'Done' }).click();
	await expect(pad).toHaveAttribute('data-phase', 'idle');

	await tabs(page).getByRole('link', { name: 'Stats' }).click();
	await expect(page).toHaveURL(/\/stats$/);
	await expectNoSideways(page);
	await button(page).click();
	await dialog(page).getByRole('button', { name: "Don't show again" }).click();
	await expect(button(page)).toHaveCount(0);
	await tabs(page).getByRole('link', { name: 'Timer' }).click();
	await expect(pad).toBeVisible();
	await expect(button(page)).toHaveCount(0);
	// The button took no room from the timer, and the settings still have it.
	const after = (await pad.boundingBox())!;
	// Within a pixel: text heights differ by fractions.
	expect(Math.abs(after.y - before.y)).toBeLessThan(1);
	expect(Math.abs(after.height - before.height)).toBeLessThan(1);
	await page.getByRole('button', { name: 'Timer settings' }).click();
	await page
		.getByRole('dialog', { name: 'Timer settings' })
		.getByRole('button', { name: 'Install' })
		.click();
	await expect(dialog(page)).toBeVisible();
});

test('inside Facebook it says to open a browser', async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 320, height: 568 },
		userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile [FB_IAB/FB4A;FBAV/480.0;]'
	});
	const page = await context.newPage();
	await open(page);
	await button(page).click();
	await expect(dialog(page)).toContainText('Open in browser');
	await expect(dialog(page).getByRole('button', { name: 'Copy link' })).toBeVisible();
	await expectNoSideways(page);
	await page.keyboard.press('Escape');
	await page.goto('/stats');
	await expect(button(page)).toBeVisible();
	await expectNoSideways(page);
	await context.close();
});

test('nothing to install, no button', async ({ page }) => {
	test.skip(isPhone(page), 'desktop only');
	await open(page);
	await expect(button(page)).toHaveCount(0);
});
