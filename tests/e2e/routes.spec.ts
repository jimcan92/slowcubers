import { expect, test } from '@playwright/test';

const PUBLIC = [
	'/',
	'/solves',
	'/stats',
	'/login',
	'/welcome',
	'/leaderboards',
	'/leaderboards/official',
	'/store',
	'/store/123',
	'/privacy',
	'/privacy/kids',
	'/terms',
	'/store-rules',
	'/data-deletion'
];

const PROTECTED = [
	'/me/settings',
	'/me/wca',
	'/me/data',
	'/store/new',
	'/store/mine',
	'/store/123/edit',
	'/mod',
	'/admin'
];

const OLD = [
	['/timer', '/'],
	['/leaderboard', '/leaderboards'],
	['/profile', '/me/settings']
] as const;

const pathOf = (location: string) => new URL(location, 'http://x').pathname;

for (const path of PUBLIC) {
	test(`public ${path} answers 200`, async ({ request }) => {
		const res = await request.get(path);
		expect(res.status()).toBe(200);
	});
}

for (const path of PROTECTED) {
	test(`protected ${path} redirects to /login when logged out`, async ({ request }) => {
		const res = await request.get(path, { maxRedirects: 0 });
		expect([302, 303, 307]).toContain(res.status());
		expect(pathOf(res.headers()['location'])).toBe('/login');
	});
}

for (const [from, to] of OLD) {
	test(`old ${from} redirects to ${to}`, async ({ request }) => {
		const res = await request.get(from, { maxRedirects: 0 });
		expect(res.status()).toBe(308);
		expect(pathOf(res.headers()['location'])).toBe(to);
	});
}

test('robots.txt disallows everything but link previews', async ({ request }) => {
	const res = await request.get('/robots.txt');
	expect(res.status()).toBe(200);
	const body = await res.text();
	expect(body).toMatch(/User-agent: \*/);
	expect(body).toMatch(/^User-agent: \*\nDisallow: \/\s*$/m);
	expect(body).toMatch(/^User-agent: facebookexternalhit\nAllow: \/$/m);
});

test('the link preview has an absolute image that exists', async ({ request, baseURL }) => {
	const html = await (await request.get('/')).text();
	const image = /property="og:image" content="([^"]+)"/.exec(html)?.[1];
	expect(image).toBe(`${baseURL}/og.png`);
	expect(html).not.toContain('__ORIGIN__');
	const res = await request.get('/og.png');
	expect(res.headers()['content-type']).toBe('image/png');
});

test('pages carry x-robots-tag noindex', async ({ request }) => {
	const res = await request.get('/privacy');
	expect(res.headers()['x-robots-tag'] ?? '').toContain('noindex');
});

for (const width of [360, 1280]) {
	test.describe(`drawer at ${width}px`, () => {
		test.use({ viewport: { width, height: 800 } });
		test('opens the links, marks the active route and closes after navigation', async ({
			page
		}) => {
			await page.goto('/solves');
			const trigger = page.getByRole('button', { name: 'Open menu' });
			const nav = page.getByTestId('drawer-nav');
			await expect(trigger).toBeVisible();
			await expect(nav).toBeHidden();
			await trigger.click();
			await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toBeFocused();
			await expect(nav).toBeVisible();
			await expect(nav.getByRole('link')).toHaveCount(3);
			await expect(nav.locator('[aria-current="page"]')).toHaveText(/Solves/);
			await nav.getByRole('link', { name: 'Stats', exact: true }).click();
			await expect(page).toHaveURL(/\/stats$/);
			await expect(nav).toBeHidden();
			await expect(page.locator('#main-drawer')).not.toBeChecked();
		});
		test('supports keyboard opening and Escape closing', async ({ page }) => {
			await page.goto('/privacy');
			const toggle = page.getByRole('button', { name: 'Open menu' });
			await toggle.focus();
			await page.keyboard.press('Space');
			await expect(page.getByTestId('drawer-nav')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.getByTestId('drawer-nav')).toBeHidden();
			await expect(toggle).toBeFocused();
		});
		test('tabbing past Theme leaves its closed choices out of the tab order', async ({ page }) => {
			await page.goto('/stats');
			await expect(page.locator('.drawer-content')).not.toHaveAttribute('inert');
			await expect(page.locator('#main-drawer')).not.toBeChecked();
			const picker = page.locator('header .dropdown');
			await picker.getByLabel('Theme', { exact: true }).focus();
			await page.keyboard.press('Tab');
			await expect(picker).not.toHaveAttribute('open');
			await expect(picker.locator('ul')).toBeHidden();
			// On desktop the menu button follows Theme in the rail; on phones the page does.
			if (width >= 1024)
				await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
			else await expect(page.locator('main :focus')).toHaveCount(1);
			await expect(page.locator('.drawer-side')).toHaveAttribute('inert');
		});
	});
}

for (const id of ['light', 'dark']) {
	test(`built-in ${id} theme persists through reload`, async ({ page }) => {
		await page.goto('/privacy');
		await expect(page.locator('.drawer-content')).not.toHaveAttribute('inert');
		await expect(page.locator('#main-drawer')).not.toBeChecked();
		const picker = page.locator('header .dropdown');
		await picker.getByLabel('Theme', { exact: true }).click();
		await expect(picker.locator('li')).toHaveCount(38);
		await picker
			.getByRole('button', { name: id === 'light' ? 'Light' : 'Dark', exact: true })
			.click();
		await expect(page.locator('html')).toHaveAttribute('data-theme', id);
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-theme', id);
		await picker.getByLabel('Theme', { exact: true }).click();
		await picker.getByRole('button', { name: 'System', exact: true }).click();
		await expect(page.locator('html')).not.toHaveAttribute('data-theme');
	});
}

test('login has no password field', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
	await expect(page.locator('input[type="password"]')).toHaveCount(0);
});
