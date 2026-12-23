import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone } from './helpers.ts';

async function login(page: Page, role: 'member' | 'mod' | 'admin') {
	const handle = `ad_${Math.random().toString(36).slice(2, 8)}`;
	const res = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: 'Ana Cruz', handle, role }
	});
	expect(res.ok()).toBe(true);
}

/** Playwright's browsers say that they are automated, and those are not counted. */
const likeAPerson = (page: Page) =>
	page.addInitScript(() =>
		Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
	);

/** The bodies of the requests to the counter. */
function posts(page: Page) {
	const list: string[][] = [];
	page.on('request', (r) => {
		if (new URL(r.url()).pathname === '/api/count') list.push(r.postDataJSON().events);
	});
	return list;
}

const timerReady = (page: Page) =>
	expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });

async function shown(page: Page, stat: string) {
	await page.goto('/admin');
	return Number(
		await page.getByTestId('today').locator(`[data-stat=${stat}] .stat-value`).innerText()
	);
}

test('members and mods get a 404, visitors the login page', async ({ page }) => {
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/login/);
	for (const role of ['member', 'mod'] as const) {
		await login(page, role);
		expect((await page.goto('/admin'))?.status()).toBe(404);
		await page.goto('/me/settings');
		await expect(page.getByRole('link', { name: 'View public profile' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'App usage' })).toHaveCount(0);
	}
});

test('an admin opens it from Settings', async ({ page }) => {
	await login(page, 'admin');
	await page.goto('/me/settings');
	await page.getByRole('link', { name: 'App usage' }).click();
	const h1 = page.getByRole('heading', { level: 1 });
	await expect(h1).toHaveText('App usage');
	await expect(h1).toHaveCount(1);
	const back = page.getByRole('link', { name: 'Back', exact: true });
	if (isPhone(page)) {
		await back.click();
		await expect(page).toHaveURL(/\/me\/settings$/);
		await page.goto('/admin');
		await expect(back).toHaveAttribute('href', '/me/settings');
	} else {
		await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
	}
	for (const id of ['today', 'week', 'month']) {
		await expect(page.getByTestId(id).locator('[data-stat]')).toHaveCount(4);
	}
	await expect(page.getByText('they are not unique people')).toBeVisible();
	await expect(
		page.getByText('Browsers that ask not to be tracked are not counted.')
	).toBeVisible();
	await page.getByText('Each day as a table').click();
	await expect(page.getByTestId('daily-table').locator('tbody tr')).toHaveCount(30);

	const res = await page.request.get('/admin');
	expect(res.headers()['cache-control']).toBe('private, no-store');
});

test('a visit from a link and a solve are counted once, and shown', async ({ page, browser }) => {
	const context = await browser.newContext();
	const admin = await context.newPage();
	await login(admin, 'admin');
	const before = { open: await shown(admin, 'open'), solve: await shown(admin, 'solve') };

	await likeAPerson(page);
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	const sent = posts(page);
	await page.goto('/?from=messenger');
	await timerReady(page);
	await expect(page).toHaveURL(/:\d+\/$/);
	await expect.poll(() => sent.flat().sort()).toEqual(['from:messenger', 'open']);

	// Nothing leaves during the solve, only after it.
	await page.keyboard.down('Space');
	await page.waitForTimeout(400);
	await page.keyboard.up('Space');
	await page.waitForTimeout(300);
	const during = sent.length;
	await page.evaluate(() => window.dispatchEvent(new Event('online')));
	expect(sent).toHaveLength(during);
	await page.keyboard.press('KeyS');
	await expect.poll(() => sent.flat()).toContain('solve');

	await page.goto('/?from=messenger');
	await timerReady(page);
	await expect(page).toHaveURL(/:\d+\/$/);
	await page.waitForTimeout(500);
	expect(sent.flat().sort()).toEqual(['from:messenger', 'open', 'solve']);

	expect(await shown(admin, 'open')).toBe(before.open + 1);
	expect(await shown(admin, 'solve')).toBe(before.solve + 1);
	await expect(
		admin
			.getByTestId('sources-table')
			.getByRole('row', { name: /Messenger/ })
			.locator('td')
			.first()
	).not.toHaveText('0');
	await context.close();
});

test('a browser that asks not to be tracked sends and keeps nothing', async ({ page }) => {
	await likeAPerson(page);
	await page.addInitScript(() =>
		Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
	);
	const sent = posts(page);
	await page.goto('/?from=qr');
	await timerReady(page);
	await expect(page).toHaveURL(/:\d+\/$/);
	await page.waitForTimeout(500);
	expect(sent).toEqual([]);
	expect(await page.evaluate(() => localStorage.getItem('slowcubers:counted'))).toBeNull();
});

test('the link of a place can be copied', async ({ page, context, baseURL }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await login(page, 'admin');
	await page.goto('/admin');
	await page.getByRole('button', { name: 'Copy link for Facebook group' }).click();
	await expect(page.getByText('Copied.')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`${baseURL}/?from=fb-group`
	);
});

test('nothing scrolls sideways at 320px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await login(page, 'admin');
	await page.goto('/admin');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('App usage');
	await expectNoSideways(page);
	// Nor inside a tile.
	const cut = await page
		.locator('.stats')
		.evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).length);
	expect(cut).toBe(0);
});

for (const theme of ['slowcubers-light', 'slowcubers-dark']) {
	test(`no serious a11y violations in ${theme}`, async ({ page }) => {
		await page.addInitScript((t) => localStorage.setItem('slowcubers:theme', t), theme);
		await login(page, 'admin');
		await page.goto('/admin');
		await page.getByText('Each day as a table').click();
		await expect(page.getByTestId('daily-table')).toBeVisible();
		const { violations } = await new AxeBuilder({ page }).analyze();
		const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
		expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
			[]
		);
	});
}
