import { expect, test, type Page } from '@playwright/test';
import { showSolves } from './helpers.ts';

const T = 1_700_000_000;
const CSTIMER = JSON.stringify({
	session1: [10, 11, 12, 13, 14].map((s, i) => [
		[0, s * 1000],
		`R U${i ? '2' : ''}`,
		'',
		T + i * 60
	]),
	session2: [[[0, 1500], 'x', '', T]],
	properties: {
		sessionData: JSON.stringify({
			1: { name: 'Main', opt: {} },
			2: { name: 'PLL', opt: { scrType: 'pll' } }
		})
	}
});

/** The import is in the timer settings. */
async function chooseFromTimer(page: Page, name: string, text: string) {
	await page.getByRole('button', { name: 'Timer settings' }).click();
	return choose(page, name, text);
}

async function choose(page: Page, name: string, text: string) {
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import solves' });
	await dialog
		.getByLabel('Export file')
		.setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
	return dialog;
}

test('imports a csTimer file once, then copies its average', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/');
	let dialog = await chooseFromTimer(page, 'cstimer.txt', CSTIMER);
	await expect(dialog.getByTestId('import-summary')).toContainText('Main');
	await expect(dialog.getByTestId('import-summary')).toContainText('PLL (1)');
	await dialog.getByRole('button', { name: 'Import 5 solves' }).click();
	await expect(page.getByText('Imported 5 solves.')).toBeVisible();
	await showSolves(page);
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(5);
	await expect(
		page.getByRole('combobox', { name: 'Session' }).locator('option:checked')
	).toHaveText('Main');

	await page.getByRole('button', { name: /^current Ao5 / }).click();
	await expect(page.getByTestId('average-value')).toHaveText('12.00');
	const average = page.getByRole('dialog', { name: 'Ao5', exact: true });
	await average.getByTitle('Show scramble larger').nth(1).click();
	const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
	await expect(large).toContainText('U2');
	await large.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(large).toBeHidden();
	await expect(average).toBeVisible();
	await page.getByRole('button', { name: 'Copy average' }).click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toContain('3x3 Ao5: 12.00\n\n1. (10.00)   R U\n2. 11.00   R U2');
	await page.keyboard.press('Escape');

	dialog = await chooseFromTimer(page, 'cstimer.txt', CSTIMER);
	await dialog.getByRole('button', { name: 'Import 5 solves' }).click();
	await expect(page.getByText('Nothing new')).toBeVisible();
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(5);
});

test('settings leads to the import, and a wrong file is refused', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Timer settings' }).click();
	const dialog = await choose(page, 'notes.txt', 'just some notes');
	await expect(dialog.getByRole('alert')).toContainText('does not look like');
	await expect(dialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
});

test('a solve can be penalised and deleted from its details', async ({ page }) => {
	await page.goto('/');
	const dialog = await chooseFromTimer(page, 'cstimer.txt', CSTIMER);
	await dialog.getByRole('button', { name: 'Import 5 solves' }).click();
	await showSolves(page);
	await page.getByRole('button', { name: /^Solve 5: 14.00/ }).click();
	const solve = page.getByRole('dialog', { name: 'Solve 5' });
	await solve.getByRole('button', { name: '+2' }).click();
	await expect(solve.getByTestId('solve-time')).toHaveText('16.00+');
	await solve.getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('button', { name: 'Delete solve', exact: true }).click();
	await expect(solve).toBeHidden();
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(4);
});

for (const width of [360, 1280]) {
	test(`/stats with long times fits at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/');
		const file = JSON.stringify({
			session1: Array.from({ length: 10 }, (_, i) => [
				[0, 754_560],
				`${"R' U2 F2 ".repeat(6)}D2`,
				'',
				T + i * 60
			]),
			properties: { sessionData: JSON.stringify({ 1: { name: 'Main', opt: {} } }) }
		});
		const dialog = await chooseFromTimer(page, 'cstimer.txt', file);
		await dialog.getByRole('button', { name: 'Import 10 solves' }).click();
		await expect(page.getByText('Imported 10 solves.')).toBeVisible();
		await page.goto('/stats');
		await expect(page.locator('[data-stat="Ao5"]')).toContainText('12:34.56');
		await expect(page.getByTestId('solve-list')).toBeVisible();
		expect(
			await page.evaluate(() => {
				const d = document.documentElement;
				const wide = [...document.querySelectorAll('[data-stat], [data-stat] *')].filter(
					(el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline'
				);
				return [d.scrollWidth - d.clientWidth, wide.length];
			})
		).toEqual([0, 0]);
		// A time stays on one line in its card.
		const value = page.locator('[data-stat="Ao5"] > p').first();
		expect((await value.boundingBox())!.height).toBeLessThanOrEqual(30);
		if (width === 1280) {
			for (const target of [
				page.getByTestId('stat-cards'),
				page.getByTestId('trend'),
				page.getByRole('img', { name: /^Personal best history/ }),
				page.getByRole('button', { name: /^Solve 10: / })
			]) {
				await expect(target).toBeInViewport({ ratio: 1 });
			}
		}
	});
}
