import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone, showSolves, tabs } from './helpers.ts';

const form = (page: Page) => page.getByRole('form', { name: 'Type your time' });
const field = (page: Page) => form(page).getByLabel('Time');

async function openSettings(page: Page) {
	await page.getByRole('button', { name: 'Timer settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Timer settings' });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Switches typing on or off in the settings, as a user does. */
async function setTyping(page: Page, on: boolean) {
	const dialog = await openSettings(page);
	await dialog.getByRole('checkbox', { name: 'Type times instead of timing' }).setChecked(on);
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
}

async function typeTime(page: Page, text: string, shown: string) {
	// Enter waits for the scramble.
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.type(text);
	await expect(page.getByTestId('typed-hint')).toContainText(shown);
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('typed-time')).toHaveText(shown);
	await expect(field(page)).toHaveValue('');
	await expect(field(page)).toBeFocused();
}

test('types times in a row, exports them, and gets the timer back', async ({ page, browser }) => {
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await setTyping(page, true);
	await expect(page.getByTestId('time')).toHaveCount(0);
	const before = await page.getByTestId('scramble').innerText();

	await field(page).click();
	await typeTime(page, '1234', '12.34');
	await expect(page.getByTestId('scramble')).not.toHaveText(before, { timeout: 30_000 });
	await typeTime(page, '10543', '1:05.43');
	await typeTime(page, '11,5', '11.50');
	await expect(page.getByTestId('records')).toContainText('PB single');

	const last = page.getByRole('group', { name: 'Last solve' });
	await last.getByRole('button', { name: '+2' }).click();
	await expect(page.getByTestId('typed-time')).toHaveText('13.50+');

	await page.reload();
	await expect(form(page)).toBeVisible({ timeout: 30_000 });
	await showSolves(page);
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(3);
	if (isPhone(page)) await tabs(page).getByRole('link', { name: 'Timer' }).click();

	const settings = await openSettings(page);
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		settings.getByRole('button', { name: 'Export' }).click()
	]);
	expect(download.suggestedFilename()).toMatch(/^slowcubers-\d{4}-\d\d-\d\d\.txt$/);
	await expect(page.getByText('Exported 3 solves.')).toBeVisible();
	const file = {
		name: 'export.txt',
		mimeType: 'text/plain',
		buffer: await readFile(await download.path())
	};

	async function importInto(target: Page) {
		await target.getByRole('button', { name: 'Import', exact: true }).click();
		const dialog = target.getByRole('dialog', { name: 'Import solves' });
		await dialog.getByLabel('Export file').setInputFiles(file);
		await dialog.getByRole('button', { name: 'Import 3 solves' }).click();
	}
	// The same device has them already, another one does not.
	await importInto(page);
	await expect(page.getByText('Nothing new')).toBeVisible();
	const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
	const device = await other.newPage();
	await device.goto('/');
	await openSettings(device);
	await importInto(device);
	await expect(device.getByText('Imported 3 solves.')).toBeVisible();
	await other.close();

	await setTyping(page, false);
	await expect(form(page)).toHaveCount(0);
	await expect(page.getByTestId('time')).toBeVisible();
});

for (const [width, height] of [
	[320, 568],
	[667, 375]
]) {
	test(`the field for typed times fits ${width} by ${height}`, async ({ page }) => {
		test.skip(!isPhone(page), 'phones only');
		await page.addInitScript(() =>
			localStorage.setItem('slowcubers:timer-settings', JSON.stringify({ typing: true }))
		);
		await page.setViewportSize({ width, height });
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await expectNoSideways(page);
		const box = (await form(page).boundingBox())!;
		const scramble = (await page.getByTestId('scramble').boundingBox())!;
		expect(box.y).toBeGreaterThanOrEqual(scramble.y + scramble.height);
		await expect(field(page)).toBeInViewport({ ratio: 1 });
		await expect(form(page).getByRole('button', { name: 'DNF' })).toBeInViewport({ ratio: 1 });
	});
}
