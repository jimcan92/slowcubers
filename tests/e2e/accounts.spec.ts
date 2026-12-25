import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { accountItem, expectNoSideways, isPhone, moreRow } from './helpers.ts';

const rand = () => Math.random().toString(36).slice(2, 8);

async function testLogin(
	page: Page,
	body: { email: string; name: string; handle?: string; ageBracket?: '13_17' | '18_plus' }
) {
	const res = await page.request.post('/api/test/login', { data: body });
	expect(res.ok()).toBe(true);
	return (await res.json()).userId as string;
}

test('the menu marks a page at once, also when it is slow to load', async ({ page }) => {
	const handle = `slow_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Slow', handle });
	const phone = isPhone(page);
	await page.goto(phone ? '/more' : '/stats');
	// The sidebar has no account page that asks the server: Me leads to the cards.
	const item = phone
		? accountItem(page)
		: page.getByRole('navigation', { name: 'Sidebar' }).getByRole('link', { name: 'Ranks' });
	await expect(item).toBeVisible({ timeout: 30_000 });
	let open = () => {};
	const held = new Promise<void>((done) => (open = done));
	await page.route(/\/(me\/profile|leaderboards\/official)\/__data\.json/, async (route) => {
		await held;
		await route.continue();
	});
	await (phone ? moreRow(page, 'Edit profile') : item).click();
	await expect(item).toHaveAttribute('aria-current', 'page');
	await expect(item.locator('.loading')).toBeVisible();
	await expect(page).toHaveURL(phone ? /\/more$/ : /\/stats$/);
	open();
	await expect(page).toHaveURL(phone ? /\/me\/profile$/ : /\/leaderboards\/official$/);
	await expect(item.locator('.loading')).toHaveCount(0);
});

test('onboarding: new login goes to /welcome, then the public profile shows the name', async ({
	page
}) => {
	const handle = `new_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'New Cuber' });

	await page.goto('/me/profile');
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
	const res = await page.request.get('/me/profile', { maxRedirects: 0 });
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
	// Phones have it in the header.
	await expect(page.getByText(`@${handle}`).filter({ visible: true })).toHaveCount(1);
	await expect(page.getByTestId('school')).toHaveCount(0);
	await expect(page.getByText(`${handle}@test.invalid`)).toHaveCount(0);
});

test('privacy toggles persist', async ({ page }) => {
	const handle = `set_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Setter', handle });
	await page.goto('/me/privacy');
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
	const account = await page.request.get('/me/profile', { maxRedirects: 0 });
	expect(new URL(account.headers()['location'], 'http://x').pathname).toBe('/login');
});

test('/data-deletion with an unknown code says not found', async ({ page }) => {
	await page.goto('/data-deletion?code=bad');
	await expect(page.getByTestId('deletion-status')).toContainText('Not found');
});

test('360px: nothing on the welcome page leaves the screen', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await testLogin(page, { email: `w_${rand()}@test.invalid`, name: 'Narrow' });
	await page.goto('/welcome');
	await page.getByLabel('13 to 17').check();
	await expect(page.getByLabel(/notice for cubers aged 13 to 17/)).toBeVisible();
	await expectNoSideways(page);
});

test('360px: the privacy toggles stay inside their card', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	const handle = `nar_${rand()}`;
	await testLogin(page, {
		email: `${handle}@test.invalid`,
		name: 'Narrow',
		handle,
		ageBracket: '13_17'
	});
	await page.goto('/me/privacy');
	const school = page.getByTestId('show-school');
	await school.check();
	const guardian = page.getByLabel(/My parent or guardian knows/);
	await expect(guardian).toBeVisible();
	await expectNoSideways(page);
	const card = (await page.locator('form[action="?/privacy"]').boundingBox())!;
	for (const control of [school, guardian, page.getByTestId('hide-wca')]) {
		const box = (await control.boundingBox())!;
		expect(box.x).toBeGreaterThan(card.x);
		expect(box.x + box.width).toBeLessThan(card.x + card.width);
	}
});

test('the cards of an account page are in one column on every screen', async ({ page }) => {
	const handle = `col_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Columns', handle });
	const card = (title: string) =>
		page
			.locator('main .card')
			.filter({ has: page.getByRole('heading', { name: title, exact: true }) });

	await page.goto('/me/login');
	for (const [width, height] of [
		[1280, 800],
		[1024, 768],
		[390, 844]
	]) {
		await page.setViewportSize({ width, height });
		// Retried, because the menu moves the page a moment after the screen size changes.
		await expect(async () => {
			const above = (await card('Login methods').boundingBox())!;
			const below = (await card('Log out').boundingBox())!;
			expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
			expect(Math.abs(below.x - above.x)).toBeLessThanOrEqual(1);
		}).toPass({ timeout: 10_000 });
		await expectNoSideways(page);
	}
});

test('More leads to the pages of the account, and back', async ({ page }) => {
	const handle = `nav_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Navigator', handle });
	await page.goto('/more');
	const back = isPhone(page)
		? page.getByRole('link', { name: 'Back', exact: true })
		: page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'More' });
	for (const [name, path, title] of [
		['Edit profile', '/me/profile', 'Edit profile'],
		['WCA ID', '/me/wca', 'WCA ID'],
		['Privacy', '/me/privacy', 'Privacy settings'],
		['Theme', '/me/theme', 'Theme'],
		['Login', '/me/login', 'Login'],
		['Your data', '/me/data', 'Your data']
	]) {
		await moreRow(page, name).click();
		await expect(page).toHaveURL(new RegExp(`${path}$`));
		await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
		await back.click();
		await expect(page).toHaveURL(/\/more$/);
	}
	await moreRow(page, 'Edit profile').click();
	await page.getByRole('link', { name: 'View public profile' }).click();
	await expect(page).toHaveURL(new RegExp(`/u/${handle}$`));
	await expect(page.getByTestId('display-name')).toHaveText('Navigator');
});

test('Log out ends the login on this device only', async ({ page, browser }) => {
	const handle = `out_${rand()}`;
	const account = { email: `${handle}@test.invalid`, name: 'Leaver', handle };
	await testLogin(page, account);
	const other = await browser.newContext();
	try {
		const page2 = await other.newPage();
		await testLogin(page2, account);

		await page.goto('/me/login');
		await page.getByRole('button', { name: 'Log out', exact: true }).click();
		await expect(page).toHaveURL(/:\d+\/$/);
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		if (!isPhone(page)) {
			const sidebar = page.getByRole('navigation', { name: 'Sidebar' });
			await expect(sidebar).toBeVisible();
			await expect(sidebar.locator('a[href="/more"]')).toHaveCount(0);
		}
		await page.goto('/more');
		await expect(moreRow(page, 'Rankings')).toBeVisible({ timeout: 30_000 });
		await expect(page.locator('a[href="/me/login"]')).toHaveCount(0);
		const mine = await page.request.get('/me/login', { maxRedirects: 0 });
		expect(new URL(mine.headers()['location'], 'http://x').pathname).toBe('/login');

		const theirs = await page2.request.get('/me/login', { maxRedirects: 0 });
		expect(theirs.status()).toBe(200);
	} finally {
		await other.close();
	}
});

test('a failed log out says so and keeps the login', async ({ page }) => {
	const handle = `stay_${rand()}`;
	await testLogin(page, { email: `${handle}@test.invalid`, name: 'Stayer', handle });
	// Requests that a service worker sends would pass by the route below.
	await page.addInitScript(() =>
		Object.defineProperty(navigator.serviceWorker, 'register', { value: async () => {} })
	);
	await page.route('**/api/auth/sign-out', (route) => route.abort());
	await page.goto('/me/login');
	await page.getByRole('button', { name: 'Log out', exact: true }).click();
	await expect(page.getByText("Couldn't log out.")).toBeVisible();
	await expect(page).toHaveURL(/\/me\/login$/);
});
