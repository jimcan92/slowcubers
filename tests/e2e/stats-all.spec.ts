import { expect, test, type Page } from '@playwright/test';
import { showSolves } from './helpers.ts';

const label = (page: Page) => page.getByTestId('phase-label');

/** A solve of about `ms`, in real time. */
async function solve(page: Page, ms: number) {
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await expect(label(page)).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await page.waitForTimeout(ms);
	await page.keyboard.press('KeyS');
	await expect(label(page)).toHaveText(/^Done/);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
}

test('Stats shows all sessions together, and the timer stays in its session', async ({ page }) => {
	await page.addInitScript(() => {
		if (localStorage.getItem('slowcubers:timer-settings')) return;
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false, preview: false })
		);
	});
	await page.goto('/');
	await solve(page, 300);
	await showSolves(page);
	const solves = page.getByTestId('recent-solves').locator('li');
	await expect(solves).toHaveCount(1);
	const session = page.getByRole('complementary').getByLabel('Session', { exact: true });
	await expect(session.locator('option')).toHaveText(['Session 1']);

	await page.getByRole('button', { name: 'New session' }).click();
	await page.getByLabel('Session name').fill('Two');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page.getByTestId('empty')).toBeVisible();

	await page.getByRole('navigation').getByRole('link', { name: 'Stats', exact: true }).click();
	await expect(page).toHaveURL(/\/stats$/);
	const picker = page.getByLabel('Session', { exact: true });
	await expect(page.getByRole('heading', { name: /in this session yet$/ })).toBeVisible();
	await picker.selectOption({ label: 'All sessions' });
	const rows = page.getByTestId('solve-list').locator('tbody tr');
	await expect(rows).toHaveCount(1);
	await expect(page.locator('[data-stat="Count"]')).toContainText('1');
	await expect(page.getByRole('button', { name: 'Rename session' })).toBeDisabled();

	// The solve is in Session 1, while Two is the session of the timer.
	await page.getByRole('button', { name: 'Edit solve 1', exact: true }).click();
	const edit = page.getByRole('dialog', { name: 'Edit solve' });
	await edit.getByRole('textbox').fill('5.55');
	await edit.getByRole('button', { name: 'Save' }).click();
	await expect(rows.first()).toContainText('5.55');
	await page.getByRole('button', { name: 'Solve 1: 5.55' }).click();
	const details = page.getByRole('dialog', { name: 'Solve 1', exact: true });
	await details.getByRole('button', { name: '+2', exact: true }).click();
	await expect(details.getByTestId('solve-time')).toHaveText('7.55+');
	await details.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(details).toBeHidden();

	await page.getByRole('button', { name: 'Delete solve 1', exact: true }).click();
	await expect(page.getByText('7.55+ will be removed from its session.')).toBeVisible();
	await page.getByRole('button', { name: 'Delete solve', exact: true }).click();
	await expect(rows).toHaveCount(0);
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(rows).toHaveCount(1);

	await page.getByRole('navigation').getByRole('link', { name: 'Timer', exact: true }).click();
	await showSolves(page);
	await expect(session.locator('option:checked')).toHaveText('Two');
	await expect(page.getByTestId('empty')).toBeVisible();
});
