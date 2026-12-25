import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { isPhone, showSolves, tabs } from './helpers.ts';

const label = (page: Page) => page.getByTestId('phase-label');
const rows = (page: Page) => page.getByTestId('recent-solves').locator('li');
const session = (page: Page) =>
	page.getByRole('complementary').getByLabel('Session', { exact: true });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Edit session' });

async function open(page: Page) {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false, preview: false })
		)
	);
	await page.goto('/');
}

/** Solves of about 0.3 s in the open session, then the list of them. */
async function solve(page: Page, times: number) {
	if (isPhone(page)) await tabs(page).getByRole('link', { name: 'Timer' }).click();
	for (let i = 0; i < times; i++) {
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		// The timer ignores presses right after a stop.
		await page.waitForTimeout(300);
		await page.keyboard.down('Space');
		await expect(label(page)).toHaveText('Release to start');
		await page.keyboard.up('Space');
		await page.waitForTimeout(300);
		await page.keyboard.press('KeyS');
		await expect(label(page)).toHaveText(/^Done/);
		await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	}
	await showSolves(page);
}

async function newSession(page: Page, name: string) {
	await page.getByRole('button', { name: 'New session' }).click();
	await page.getByRole('dialog', { name: 'New session' }).getByLabel('Session name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(session(page).locator('option:checked')).toHaveText(name);
}

test('merge, clear and delete a session, each with a question and Undo', async ({ page }) => {
	await open(page);
	await solve(page, 1);
	await newSession(page, 'Two');
	await solve(page, 2);
	await expect(rows(page)).toHaveCount(2);
	const edit = page.getByRole('button', { name: 'Edit session' });
	const undo = page.getByRole('button', { name: 'Undo' });
	const press = (name: string) => dialog(page).getByRole('button', { name, exact: true }).click();

	await edit.click();
	await dialog(page).getByLabel('Merge into another session').selectOption({ label: 'Session 1' });
	await press('Merge');
	await expect(dialog(page)).toContainText('Merge Two and its 2 solves into Session 1?');
	await press('Merge');
	await expect(dialog(page)).toBeHidden();
	await expect(rows(page)).toHaveCount(3);
	await expect(session(page).locator('option')).toHaveText(['Session 1']);
	await undo.click();
	await expect(session(page).locator('option:checked')).toHaveText('Two');
	await expect(rows(page)).toHaveCount(2);

	await edit.click();
	await press('Clear solves');
	await press('Back');
	await press('Clear solves');
	await press('Clear solves');
	await expect(page.getByTestId('empty')).toBeVisible();
	await undo.click();
	await expect(rows(page)).toHaveCount(2);

	await edit.click();
	await press('Delete session');
	await expect(dialog(page)).toContainText('Delete Two and its 2 solves?');
	await press('Delete session');
	await expect(session(page).locator('option')).toHaveText(['Session 1']);
	await expect(rows(page)).toHaveCount(1);
	await edit.click();
	await expect(dialog(page).getByRole('button', { name: 'Delete session' })).toHaveCount(0);
	await press('Cancel');

	await page.reload();
	await showSolves(page);
	await expect(session(page).locator('option')).toHaveText(['Session 1']);
	await expect(rows(page)).toHaveCount(1);
});

test('a comment is saved on Escape, and a solve moves to another session', async ({ page }) => {
	await open(page);
	await solve(page, 1);
	await newSession(page, 'Two');
	await solve(page, 1);

	const details = page.getByRole('dialog', { name: 'Solve 1', exact: true });
	await rows(page).getByRole('button').click();
	await details.getByLabel('Comment').fill('Lucky last layer');
	// Browsers ignore Escape until the dialog has been painted, which takes a while on a busy machine.
	await expect(async () => {
		await page.keyboard.press('Escape');
		await expect(details).toBeHidden({ timeout: 500 });
	}).toPass();
	await expect(rows(page).getByRole('button', { name: /, has a comment$/ })).toBeVisible();
	await page.reload();
	await showSolves(page);
	await rows(page).getByRole('button').click();
	await expect(details.getByLabel('Comment')).toHaveValue('Lucky last layer');

	await details.getByLabel('Move to session').selectOption({ label: 'Session 1' });
	await details.getByRole('button', { name: 'Move', exact: true }).click();
	await expect(details).toBeHidden();
	await expect(page.getByText('Solve moved to Session 1')).toBeVisible();
	await expect(page.getByTestId('empty')).toBeVisible();
	await session(page).selectOption({ label: 'Session 1' });
	await expect(rows(page)).toHaveCount(2);
	await expect(rows(page).getByRole('button', { name: /, has a comment$/ })).toHaveCount(1);
});

test('a move and a comment reach another device', async ({ page, browser }, info) => {
	test.setTimeout(90_000);
	const tag = info.project.name.replace(/[^a-z0-9]/g, '').slice(0, 12);
	const login = async (request: APIRequestContext) => {
		const res = await request.post('/api/test/login', {
			data: {
				email: `move-${tag}@test.invalid`,
				name: 'Move Tester',
				handle: `move_${tag}`,
				ageBracket: '18_plus'
			}
		});
		expect(res.ok()).toBe(true);
	};
	await login(page.request);
	await open(page);
	const pushed = page.waitForResponse((r) => r.url().endsWith('/api/solves/sync') && r.ok());
	await solve(page, 1);
	await pushed;

	const other = await browser.newContext();
	try {
		await login(other.request);
		const page2 = await other.newPage();
		await open(page2);
		await showSolves(page2);
		await expect(rows(page2)).toHaveCount(1, { timeout: 15_000 });

		await newSession(page, 'Two');
		await session(page).selectOption({ label: 'Session 1' });
		const deletes: string[] = [];
		page.on('request', (r) => {
			if (r.url().endsWith('/api/solves/delete')) deletes.push(r.url());
		});
		const updated = page.waitForResponse((r) => r.url().endsWith('/api/solves/update') && r.ok());
		await rows(page).getByRole('button').click();
		const details = page.getByRole('dialog', { name: 'Solve 1', exact: true });
		await details.getByLabel('Comment').fill('From the first device');
		await details.getByLabel('Move to session').selectOption({ label: 'Two' });
		await details.getByRole('button', { name: 'Move', exact: true }).click();
		await updated;
		expect(deletes).toEqual([]);

		// Coming back online makes the second device sync at once.
		await other.setOffline(true);
		await other.setOffline(false);
		await expect(page2.getByTestId('empty')).toBeVisible({ timeout: 15_000 });
		// The names of sessions stay on their device.
		await session(page2).selectOption({ label: 'Synced session' });
		await expect(rows(page2).getByRole('button', { name: /, has a comment$/ })).toBeVisible();
	} finally {
		await other.close();
	}
});
