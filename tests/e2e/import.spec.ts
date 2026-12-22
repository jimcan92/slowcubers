import { expect, test, type Page } from '@playwright/test';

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
	await page.goto('/solves');
	let dialog = await choose(page, 'cstimer.txt', CSTIMER);
	await expect(dialog.getByTestId('import-summary')).toContainText('Main');
	await expect(dialog.getByTestId('import-summary')).toContainText('PLL (1)');
	await dialog.getByRole('button', { name: 'Import 5 solves' }).click();
	await expect(page.getByText('Imported 5 solves.')).toBeVisible();
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(5);
	await expect(page.getByLabel('Session').locator('option:checked')).toHaveText('Main');

	await page.getByRole('button', { name: /^current Ao5 / }).click();
	await expect(page.getByTestId('average-value')).toHaveText('12.00');
	await page.getByRole('button', { name: 'Copy average' }).click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toContain('3x3 Ao5: 12.00\n\n1. (10.00)   R U\n2. 11.00   R U2');
	await page.keyboard.press('Escape');

	dialog = await choose(page, 'cstimer.txt', CSTIMER);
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
	await page.goto('/solves');
	const dialog = await choose(page, 'cstimer.txt', CSTIMER);
	await dialog.getByRole('button', { name: 'Import 5 solves' }).click();
	await page.getByRole('button', { name: /^Solve 5: 14.00/ }).click();
	const solve = page.getByRole('dialog', { name: 'Solve 5' });
	await solve.getByRole('button', { name: '+2' }).click();
	await expect(solve.getByTestId('solve-time')).toHaveText('16.00+');
	await solve.getByRole('button', { name: 'Delete' }).click();
	await expect(solve).toBeHidden();
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(4);
});
