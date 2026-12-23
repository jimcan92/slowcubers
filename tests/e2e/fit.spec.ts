import { expect, test, type Page } from '@playwright/test';
import { isPhone } from './helpers.ts';

const CSTIMER = JSON.stringify({
	session1: Array.from({ length: 60 }, (_, i) => [
		[0, 9000 + ((i * 737) % 4000)],
		"R U R' U'",
		'',
		1_700_000_000 + i * 60
	]),
	properties: { sessionData: JSON.stringify({ 1: { name: 'Main', opt: {} } }) }
});

/** Opens /stats with 60 solves: two pages of the list. */
async function importSolves(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Timer settings' }).click();
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import solves' });
	await dialog.getByLabel('Export file').setInputFiles({
		name: 'cstimer.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from(CSTIMER)
	});
	await dialog.getByRole('button', { name: 'Import 60 solves' }).click();
	await expect(page.getByText('Imported 60 solves.')).toBeVisible();
	await page.goto('/stats');
	await expect(page.getByTestId('solve-list')).toBeVisible();
}

const pageOverflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

for (const height of [720, 900]) {
	test(`the world ranking fits a ${height}px desktop screen and scrolls inside`, async ({
		page
	}) => {
		test.skip(isPhone(page), 'desktop only');
		await page.setViewportSize({ width: 1280, height });
		for (const job of ['wca-import', 'wca-records']) {
			expect((await page.request.post(`/api/test/${job}`, { data: {} })).ok()).toBe(true);
		}
		await page.goto('/leaderboards/official');
		await expect(page.getByTestId('official-table')).toBeVisible();
		await expect(page.getByTestId('event-records')).toBeInViewport();
		expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
		await expect(page.getByTestId('wca-attribution')).toBeInViewport({ ratio: 1 });
	});

	test(`stats with many solves fit a ${height}px desktop screen`, async ({ page }) => {
		test.skip(isPhone(page), 'desktop only');
		await page.setViewportSize({ width: 1280, height });
		await importSolves(page);
		expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
		await expect(page.getByRole('button', { name: 'Older' })).toBeInViewport({ ratio: 1 });

		// The header stays; the next page starts at its top.
		const list = page.getByTestId('solve-list');
		await list.getByRole('button', { name: /^Solve 11:/ }).scrollIntoViewIfNeeded();
		await expect(list.getByRole('columnheader', { name: 'Result' })).toBeInViewport();
		await page.getByRole('button', { name: 'Older' }).click();
		await expect(list.getByRole('button', { name: /^Solve 10:/ })).toBeInViewport({ ratio: 1 });
	});
}

test('phones: the solve list is no taller than the screen', async ({ page }) => {
	test.skip(!isPhone(page), 'phones only');
	await importSolves(page);
	const box = (await page.getByRole('region', { name: 'Solves' }).boundingBox())!;
	expect(box.height).toBeLessThanOrEqual(page.viewportSize()!.height * 0.75 + 1);
});
