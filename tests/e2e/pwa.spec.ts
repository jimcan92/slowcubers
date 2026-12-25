import { expect, test, type Page } from '@playwright/test';
import { isPhone, moreRow, showSolves, tabs } from './helpers.ts';

/** One online visit, until the service worker has saved what it needs. */
async function visit(page: Page, path: string) {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	await page.goto(path);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
}

const scramble = (page: Page) => page.getByTestId('scramble');
const statsTitle = (page: Page) => page.getByRole('heading', { name: 'Stats', exact: true });

async function pixelSize(page: Page, src: string) {
	return page.evaluate(async (url) => {
		const img = new Image();
		img.src = url;
		await img.decode();
		return `${img.naturalWidth}x${img.naturalHeight}`;
	}, src);
}

test('the manifest and its icons', async ({ page }) => {
	await page.goto('/');
	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	const res = await page.request.get(new URL(href!, page.url()).href);
	expect(res.status()).toBe(200);
	expect(res.headers()['content-type']).toContain('application/manifest+json');
	const manifest = await res.json();
	expect(manifest).toMatchObject({
		id: '/',
		start_url: '/',
		scope: '/',
		name: 'SlowCubers',
		short_name: 'SlowCubers',
		display: 'standalone'
	});
	expect(manifest.orientation).toBeUndefined();
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
		'content',
		manifest.theme_color
	);

	const icons = manifest.icons as { src: string; sizes: string; type: string; purpose: string }[];
	expect(icons.map((i) => `${i.purpose} ${i.sizes}`).sort()).toEqual([
		'any 192x192',
		'any 512x512',
		'any any',
		'maskable 512x512'
	]);
	for (const icon of icons) {
		const file = await page.request.get(icon.src);
		expect(file.status(), icon.src).toBe(200);
		expect(file.headers()['content-type'], icon.src).toContain(icon.type);
		if (icon.sizes !== 'any') expect(await pixelSize(page, icon.src)).toBe(icon.sizes);
	}

	const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
	expect(await pixelSize(page, touch!)).toBe('180x180');
});

test('the service worker is registered once, with the version in its URL', async ({ page }) => {
	await visit(page, '/');
	const workers = await page.evaluate(async () =>
		(await navigator.serviceWorker.getRegistrations()).map((r) => ({
			scope: new URL(r.scope).pathname,
			url: (r.active ?? r.waiting ?? r.installing)!.scriptURL
		}))
	);
	expect(workers).toHaveLength(1);
	expect(workers[0].scope).toBe('/');
	expect(workers[0].url).toMatch(/\/service-worker\.js\?v=.+/);
});

test('offline: / opens after one online visit', async ({ page, context }) => {
	await visit(page, '/');
	await context.setOffline(true);
	await page.reload();
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
});

test('offline: /stats opens after one online visit', async ({ page, context }) => {
	await visit(page, '/stats');
	await context.setOffline(true);
	await page.reload();
	await expect(statsTitle(page)).toBeVisible({ timeout: 30_000 });
	await expect(page).toHaveURL(/\/stats$/);
});

test('offline: /more opens after one online visit', async ({ page, context }) => {
	await visit(page, '/');
	await context.setOffline(true);
	await page.goto('/more');
	await expect(moreRow(page, 'Rankings')).toBeVisible({ timeout: 30_000 });
	await expect(page).toHaveURL(/\/more$/);
});

test('offline: a page that needs the server goes to the timer', async ({ page, context }) => {
	await visit(page, '/');
	await context.setOffline(true);
	await page.goto('/me/profile');
	await expect(page.getByText('That page needs an internet connection.')).toBeVisible();
	await expect(page).toHaveURL(/:\d+\/$/);
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
});

test('offline: the rankings in the menu go to the timer and says why', async ({
	page,
	context
}) => {
	await visit(page, '/');
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	await context.setOffline(true);
	if (isPhone(page)) {
		await tabs(page).getByRole('link', { name: 'More', exact: true }).click();
		await moreRow(page, 'Rankings').click();
	} else await page.getByRole('link', { name: 'Ranks', exact: true }).click();
	await expect(page.getByText('That page needs an internet connection.')).toBeVisible();
	await expect(page).toHaveURL(/:\d+\/$/);
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
});

test('offline: a solve is still there after a reload', async ({ page, context }) => {
	await visit(page, '/');
	await context.setOffline(true);
	await page.reload();
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });

	const label = page.getByTestId('phase-label');
	await page.keyboard.down('Space');
	await expect(label).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await expect(label).toHaveText('Solving');
	await page.waitForTimeout(300);
	await page.keyboard.press('KeyS');
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	const time = (await page.getByTestId('time').textContent())!.trim();
	expect(time).toMatch(/^\d+\.\d\d$/);

	await page.reload();
	await showSolves(page);
	await expect(page.getByTestId('recent-solves')).toContainText(time);
	await page.goto('/stats');
	await expect(page.getByTestId('solve-list')).toContainText(time);
});

test('offline: no trace of the member after logging out', async ({ page, context }) => {
	const handle = `pwa_${Math.random().toString(36).slice(2, 8)}`;
	const login = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: 'Pwa', handle }
	});
	expect(login.ok()).toBe(true);
	const account = page.locator('[aria-label="Sidebar"] a[href="/more"], a[href="/me/login"]');

	await visit(page, '/');
	await context.setOffline(true);
	await page.reload();
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	// Phones have the links on /more.
	if (isPhone(page)) await page.goto('/more');
	await expect(account.first()).toBeVisible({ timeout: 30_000 });

	await context.setOffline(false);
	await page.goto('/me/login');
	await page.getByRole('button', { name: 'Log out of all devices' }).click();
	await page.getByRole('button', { name: 'Log out everywhere' }).click();
	// From the start of the path: the page of the button ends in /login too.
	await expect(page).toHaveURL(/:\d+\/login/);

	await context.setOffline(true);
	for (const [path, shown] of [
		['/', scramble(page)],
		['/stats', statsTitle(page)],
		['/more', moreRow(page, 'Rankings')]
	] as const) {
		await page.goto(path);
		await expect(shown).toBeVisible({ timeout: 30_000 });
		await expect(account).toHaveCount(0);
	}
});
