import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone, moreRow, tabs } from './helpers.ts';

const LINKS = ['Privacy', 'Kids privacy', 'Terms', 'Store rules', 'Source code (AGPL-3.0)'];

const footer = (page: Page) => page.locator('footer');
const legal = (page: Page) => page.getByRole('navigation', { name: 'Legal' });
const back = (page: Page) => page.getByRole('link', { name: 'Back', exact: true });
const brand = (page: Page) => page.getByRole('link', { name: 'SlowCubers home' });
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const header = (page: Page) => page.locator('header').first();

async function login(page: Page, displayName = 'Ana Cruz') {
	const handle = `af_${Math.random().toString(36).slice(2, 8)}`;
	const res = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: displayName, handle }
	});
	expect(res.ok()).toBe(true);
	return handle;
}

async function expectLinks(page: Page) {
	// By role, so only what is shown and read out: one list, not the hidden footer too.
	await expect(legal(page)).toHaveCount(1);
	for (const name of LINKS) {
		await expect(legal(page).getByRole('link', { name, exact: true })).toBeVisible();
	}
}

test.describe('phones', () => {
	test.beforeEach(({ page }) => {
		test.skip(!isPhone(page), 'phones only');
	});

	test('no footer, but its links are in the HTML', async ({ page, request }) => {
		for (const path of ['/stats', '/leaderboards/official', '/privacy', '/login']) {
			await page.goto(path);
			await expect(h1(page)).toBeVisible();
			await expect(footer(page)).toBeHidden();
		}
		const html = await (await request.get('/login')).text();
		expect(html).toMatch(/<footer[\s\S]*href="\/privacy"[\s\S]*<\/footer>/);
	});

	test('the legal links are on More, the login page and in the timer settings', async ({
		page
	}) => {
		for (const path of ['/more', '/login']) {
			await page.goto(path);
			await expectLinks(page);
		}

		await page.goto('/');
		await page.getByRole('button', { name: 'Timer settings' }).click();
		await expectLinks(page);

		await login(page);
		await page.goto('/more');
		await expect(moreRow(page, 'Your data')).toBeVisible({ timeout: 30_000 });
		await expectLinks(page);
	});

	test('tab pages have their title in the header, without Back', async ({ page }) => {
		await login(page);
		for (const [path, title] of [
			['/stats', 'Stats'],
			['/algs', 'Algorithms'],
			['/more', 'More']
		]) {
			await page.goto(path);
			await expect(h1(page)).toHaveCount(1);
			await expect(header(page).getByRole('heading', { level: 1 })).toHaveText(title);
			await expect(back(page)).toHaveCount(0);
			await expect(brand(page)).toHaveCount(0);
		}
	});

	test('More leads to the rankings and the account, which have Back to it', async ({ page }) => {
		await page.goto('/login');
		await expect(back(page)).toHaveAttribute('href', '/more');
		const handle = await login(page);
		await page.goto('/stats');
		await tabs(page).getByRole('link', { name: 'More', exact: true }).click();
		for (const [row, path, title] of [
			['Rankings', '/leaderboards/official', 'Official WCA rankings'],
			['3D cube', '/cube', '3D cube'],
			['My profile', `/u/${handle}`, 'Ana Cruz'],
			['Friends', '/friends', 'Friends'],
			['Edit profile', '/me/profile', 'Edit profile'],
			['WCA ID', '/me/wca', 'WCA ID'],
			['Privacy', '/me/privacy', 'Privacy settings'],
			['Theme', '/me/theme', 'Theme'],
			['Login', '/me/login', 'Login'],
			['Your data', '/me/data', 'Your data']
		]) {
			await moreRow(page, row).click();
			await expect(page).toHaveURL(new RegExp(`${path}$`));
			await expect(h1(page)).toHaveText(title);
			await back(page).click();
			await expect(page).toHaveURL(/\/more$/);
		}
		for (const [path, title] of [
			['/leaderboards/official', 'Official WCA rankings'],
			['/leaderboards/records', 'WCA records'],
			['/leaderboards/friends', 'Friends ranking'],
			['/friends', 'Friends'],
			['/me/profile', 'Edit profile'],
			['/me/wca', 'WCA ID'],
			['/me/privacy', 'Privacy settings'],
			['/me/theme', 'Theme'],
			['/me/login', 'Login'],
			['/me/data', 'Your data']
		]) {
			await page.goto(path);
			await expect(header(page).getByRole('heading', { level: 1 })).toHaveText(title);
			await expect(back(page)).toHaveAttribute('href', '/more');
			await expect(brand(page)).toHaveCount(0);
		}
	});

	test('the server sends the title and Back', async ({ browser, baseURL }) => {
		const context = await browser.newContext({
			baseURL,
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 }
		});
		const page = await context.newPage();
		await page.goto('/privacy');
		await expect(h1(page)).toHaveCount(1);
		await expect(header(page).getByRole('heading', { level: 1 })).toHaveText('Privacy notice');
		await expect(back(page)).toHaveAttribute('href', '/');
		await context.close();
	});

	test('Back goes to the page before', async ({ page }) => {
		const handle = await login(page);
		await page.goto('/leaderboards/friends');
		await page.getByRole('link', { name: 'Add a friend' }).click();
		await expect(h1(page)).toHaveText('Friends');
		await back(page).click();
		await expect(page).toHaveURL(/\/leaderboards\/friends$/);

		await tabs(page).getByRole('link', { name: 'More', exact: true }).click();
		await moreRow(page, 'Edit profile').click();
		await page.getByRole('link', { name: 'View public profile' }).click();
		await expect(page).toHaveURL(new RegExp(`/u/${handle}$`));
		// The handle is in the header, the name is the heading of the page.
		await expect(header(page).getByText(`@${handle}`)).toBeVisible();
		await expect(page.locator('main').getByText(`@${handle}`)).toBeHidden();
		await expect(h1(page)).toHaveCount(1);
		await expect(h1(page)).toHaveText('Ana Cruz');
		await back(page).click();
		await expect(page).toHaveURL(/\/me\/profile$/);
	});

	test('Back goes to the parent when the page was opened directly', async ({ page }) => {
		await page.goto('/privacy/kids');
		await expect(h1(page)).toHaveText('Privacy for cubers aged 13 to 17');
		const entries = await page.evaluate(() => history.length);
		await back(page).click();
		await expect(page).toHaveURL(/\/privacy$/);
		await expect(h1(page)).toHaveText('Privacy notice');
		// In place of the page, so Back does not return to it.
		expect(await page.evaluate(() => history.length)).toBe(entries);
		await back(page).click();
		await expect(page).toHaveURL(/:\d+\/$/);
	});

	test('a notch, on both sides and at the bottom, covers nothing', async ({ page }) => {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setSafeAreaInsetsOverride', {
			insets: { top: 47, bottom: 34, left: 44, right: 44 }
		});
		await page.goto('/privacy');
		const { width, height } = page.viewportSize()!;
		const at = async (locator: ReturnType<Page['locator']>) => (await locator.boundingBox())!;
		const arrow = await at(back(page));
		expect(arrow.y).toBeGreaterThanOrEqual(47);
		expect(arrow.x).toBeGreaterThanOrEqual(44);
		const theme = await at(header(page).getByLabel('Theme'));
		expect(theme.x + theme.width).toBeLessThanOrEqual(width - 44);
		const last = await at(tabs(page).getByRole('link', { name: 'More' }));
		expect(last.y + last.height).toBeLessThanOrEqual(height - 34);
		expect(last.x + last.width).toBeLessThanOrEqual(width - 44);
		expect((await at(page.getByText('Last updated'))).x).toBeGreaterThanOrEqual(44);
		expect((await at(page.locator('.toast'))).y).toBeLessThanOrEqual(last.y);
	});

	test('offline is an icon in the header, and its message is centered', async ({
		page,
		context
	}) => {
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		const main = (await page.locator('main').boundingBox())!;
		await context.setOffline(true);
		const icon = header(page).getByRole('button', { name: 'Offline' });
		await expect(icon).toBeInViewport({ ratio: 1 });
		// Nothing below the header moves.
		expect(await page.locator('main').boundingBox()).toEqual(main);

		await icon.click();
		const toast = page.locator('.toast .alert');
		await expect(toast).toContainText('Your solves are saved');
		const { width } = page.viewportSize()!;
		// Polled: it grows in.
		await expect
			.poll(async () => {
				const box = (await toast.boundingBox())!;
				return Math.abs(box.x + box.width / 2 - width / 2);
			})
			.toBeLessThanOrEqual(1);
		expect((await toast.boundingBox())!.x).toBeGreaterThanOrEqual(15);
	});

	test('labels are not selected when held, times and texts are', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await expect(page.getByTestId('scramble')).not.toHaveCSS('user-select', 'none');
		await expect(tabs(page)).toHaveCSS('user-select', 'none');
		// Pull to refresh stays in a browser tab.
		await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'auto');
	});

	test('320px: the header fits long titles, and nothing scrolls sideways', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 568 });
		const handle = await login(page, 'Maximiliana Concepcion dela Cruz-Santos');
		for (const path of [
			'/more',
			'/cube',
			'/leaderboards/official',
			'/privacy/kids',
			'/me/profile',
			'/me/privacy',
			'/me/theme',
			'/me/login',
			'/me/data',
			'/friends',
			`/u/${handle}`
		]) {
			await page.goto(path);
			await expect(h1(page)).toHaveCount(1);
			await expect(header(page).getByRole('button', { name: 'Install app' })).toBeInViewport({
				ratio: 1
			});
			await expect(header(page).getByLabel('Theme')).toBeInViewport({ ratio: 1 });
			await expectNoSideways(page);
		}
	});
});

test('desktop keeps its footer, its brand and the title in the page', async ({ page }) => {
	test.skip(isPhone(page), 'desktop only');
	await login(page);
	for (const [path, title] of [
		['/stats', 'Stats'],
		['/algs', 'Algorithms'],
		['/more', 'More'],
		['/privacy', 'Privacy notice'],
		['/me/profile', 'Edit profile'],
		['/me/privacy', 'Privacy settings'],
		['/me/theme', 'Theme'],
		['/me/login', 'Login'],
		['/me/data', 'Your data']
	]) {
		await page.goto(path);
		await expect(page.getByRole('navigation', { name: 'Sidebar' })).toBeVisible();
		await expect(h1(page)).toHaveCount(1);
		await expect(page.locator('main').getByRole('heading', { level: 1 })).toHaveText(title);
		await expect(footer(page)).toBeVisible();
		await expectLinks(page);
		await expect(brand(page)).toBeVisible();
		await expect(back(page)).toHaveCount(0);
	}
	await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
});
