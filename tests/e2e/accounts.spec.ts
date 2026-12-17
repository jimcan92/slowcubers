import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const rand = () => Math.random().toString(36).slice(2, 8);

async function testLogin(
	page: Page,
	body: { email: string; name: string; handle?: string; ageBracket?: '13_17' | '18_plus' }
) {
	const res = await page.request.post('/api/test/login', { data: body });
	expect(res.ok()).toBe(true);
	return (await res.json()).userId as string;
}

test('onboarding: new login goes to /welcome, then the public profile shows the name', async ({
	page
}) => {
	const handle = `new_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'New Cuber' });

	await page.goto('/me/settings');
	await expect(page).toHaveURL(/\/welcome$/);

	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill('Ana Cubes');
	await page.getByLabel('18 or older').check();
	await page.getByLabel('Region').selectOption('070000000');
	await page.getByLabel('Province').selectOption('072200000');
	await page.getByLabel('City or municipality').selectOption('072217000');
	await page.getByLabel(/I have read the privacy notice/).check();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page).toHaveURL(/\/$/);

	await page.goto(`/u/${handle}`);
	await expect(page.getByTestId('display-name')).toHaveText('Ana Cubes');
	await expect(page.getByTestId('place')).toContainText('City of Cebu');
});

test('a taken handle shows an error and keeps the form', async ({ page }) => {
	const handle = `dup_${rand()}`;
	await testLogin(page, { email: `${handle}-a@test.invalid`, name: 'A', handle });
	await page.context().clearCookies();
	await testLogin(page, { email: `${handle}-b@test.invalid`, name: 'B' });

	await page.goto('/welcome');
	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill('Bea');
	await page.getByLabel('18 or older').check();
	await page.getByLabel('Region').selectOption('070000000');
	await page.getByLabel(/I have read the privacy notice/).check();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByText('That handle is taken.')).toBeVisible();
	await expect(page.getByLabel('Display name')).toHaveValue('Bea');
});

test('under 13 deletes the login and returns to the timer', async ({ page }) => {
	await testLogin(page, { email: `kid_${rand()}@test.invalid`, name: 'Kid' });
	await page.goto('/welcome');
	await page.getByLabel('Under 13').check();
	await page.getByRole('button', { name: 'Delete this login' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByText('you must be 13 or older')).toBeVisible();
	const res = await page.request.get('/me/settings', { maxRedirects: 0 });
	expect(new URL(res.headers()['location'], 'http://x').pathname).toBe('/login');
});

test('a minor profile shows only name, handle, PBs and place', async ({ page }) => {
	const handle = `teen_${rand()}`;
	await testLogin(page, {
		email: `${handle}@test.invalid`,
		name: 'Real Full Name',
		handle,
		ageBracket: '13_17'
	});
	await page.goto(`/u/${handle}`);
	await expect(page.getByTestId('display-name')).toBeVisible();
	await expect(page.getByText(`@${handle}`)).toBeVisible();
	await expect(page.getByTestId('school')).toHaveCount(0);
	await expect(page.getByText(`${handle}@test.invalid`)).toHaveCount(0);
});

test('settings toggles persist', async ({ page }) => {
	const handle = `set_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Setter', handle });
	await page.goto('/me/settings');
	const hide = page.getByTestId('hide-wca');
	await expect(hide).not.toBeChecked();
	await hide.check();
	await page.getByRole('button', { name: 'Save privacy' }).click();
	await expect(page.getByText('Saved')).toBeVisible();
	await page.reload();
	await expect(page.getByTestId('hide-wca')).toBeChecked();
});

test('/me/data downloads a JSON export', async ({ page }) => {
	const handle = `exp_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Exporter', handle });
	await page.goto('/me/data');
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByTestId('export-json').click()
	]);
	const path = await download.path();
	const data = JSON.parse(await readFile(path, 'utf8'));
	expect(data.profile.handle).toBe(handle);
	expect(Array.isArray(data.solves)).toBe(true);
	expect(JSON.stringify(data)).not.toMatch(/accessToken|refreshToken/);
});

test('deleting the account logs out and hides the profile', async ({ page }) => {
	const handle = `del_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Deleter', handle });
	await page.goto('/me/data');
	const button = page.getByRole('button', { name: 'Delete my account' });
	await expect(button).toBeDisabled();
	await page.getByLabel(/Type your handle/).fill(handle);
	await button.click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByText('scheduled for deletion')).toBeVisible();

	const profile = await page.request.get(`/u/${handle}`);
	expect(profile.status()).toBe(404);
	const settings = await page.request.get('/me/settings', { maxRedirects: 0 });
	expect(new URL(settings.headers()['location'], 'http://x').pathname).toBe('/login');
});

test('/data-deletion with an unknown code says not found', async ({ page }) => {
	await page.goto('/data-deletion?code=bad');
	await expect(page.getByTestId('deletion-status')).toContainText('Not found');
});
