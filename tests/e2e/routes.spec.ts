import { expect, test } from '@playwright/test';

const PUBLIC = [
	'/',
	'/stats',
	'/login',
	'/welcome',
	'/u/someone',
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

test('robots.txt disallows everything', async ({ request }) => {
	const res = await request.get('/robots.txt');
	expect(res.status()).toBe(200);
	const body = await res.text();
	expect(body).toMatch(/User-agent: \*/);
	expect(body).toMatch(/^Disallow: \/\s*$/m);
});

test('pages carry x-robots-tag noindex', async ({ request }) => {
	const res = await request.get('/privacy');
	expect(res.headers()['x-robots-tag'] ?? '').toContain('noindex');
});

test.describe('phone 360px', () => {
	test.use({ viewport: { width: 360, height: 740 } });

	test('dock shows 5 tabs and the sidebar is hidden', async ({ page }) => {
		await page.goto('/privacy');
		const dock = page.getByTestId('dock');
		await expect(dock).toBeVisible();
		await expect(dock.getByRole('link')).toHaveCount(5);
		await expect(page.getByTestId('sidebar')).toBeHidden();
	});

	test('active tab is marked', async ({ page }) => {
		await page.goto('/store');
		await expect(page.getByTestId('dock').locator('[aria-current="page"]')).toHaveText(/Store/);
	});
});

test.describe('desktop 1280px', () => {
	test.use({ viewport: { width: 1280, height: 800 } });

	test('sidebar is visible and the dock is hidden', async ({ page }) => {
		await page.goto('/privacy');
		await expect(page.getByTestId('sidebar')).toBeVisible();
		await expect(page.getByTestId('dock')).toBeHidden();
	});
});

test('login has no password field', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByRole('heading', { level: 1, name: 'Log in' })).toBeVisible();
	await expect(page.locator('input[type="password"]')).toHaveCount(0);
});
