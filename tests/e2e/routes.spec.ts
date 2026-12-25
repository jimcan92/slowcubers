import { expect, test } from '@playwright/test';
import { expectNoSideways } from './helpers.ts';

const PUBLIC = [
	'/',
	'/stats',
	'/algs',
	'/algs?set=pll',
	'/practice',
	'/practice?case=pll-t',
	'/more',
	'/cube',
	'/two-hand',
	'/login',
	'/welcome',
	'/leaderboards/official',
	'/leaderboards/official?scope=world',
	'/leaderboards/records',
	'/leaderboards/friends',
	'/store',
	'/store/123',
	'/privacy',
	'/privacy/kids',
	'/terms',
	'/store-rules',
	'/data-deletion'
];

const PROTECTED = [
	'/friends',
	'/friends/someone',
	'/friends/add/AbCdEfGhIjKlMnOpQrStUv-_',
	'/me/profile',
	'/me/privacy',
	'/me/theme',
	'/me/login',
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
	['/solves', '/'],
	['/leaderboard', '/leaderboards/official'],
	['/profile', '/more']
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

for (const [from, to] of [
	['/me', '/more'],
	['/me/settings', '/more'],
	['/me/settings?a=1', '/more?a=1']
]) {
	test(`${from} redirects to ${to}`, async ({ request }) => {
		const res = await request.get(from, { maxRedirects: 0 });
		expect(res.status()).toBe(307);
		expect(res.headers()['location']).toBe(to);
	});
}

test('/leaderboards redirects to the official rankings for now', async ({ request }) => {
	const res = await request.get('/leaderboards?event=222', { maxRedirects: 0 });
	expect(res.status()).toBe(307);
	expect(res.headers()['location']).toBe('/leaderboards/official?event=222');
});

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
	test.describe(`navigation at ${width}px`, () => {
		test.use({ viewport: { width, height: 800 } });
		test('sidebar or tabs replace the drawer and mark the active route', async ({ page }) => {
			await page.goto('/');
			await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
			const nav = page.getByRole('navigation', { name: width >= 1024 ? 'Sidebar' : 'Tabs' });
			await expect(nav).toBeVisible();
			await expect(nav.getByRole('link')).toHaveText([
				/Timer/,
				/Stats/,
				/Algs/,
				width >= 1024 ? /Ranks/ : /More/
			]);
			await expect(nav.getByRole('button')).toHaveText([/Solves/]);
			await expect(nav.locator('[aria-current="page"]')).toHaveText(/Timer/);
			await nav.getByRole('link', { name: 'Stats', exact: true }).click();
			await expect(page).toHaveURL(/\/stats$/);
			await expect(nav.locator('[aria-current="page"]')).toHaveText(/Stats/);
		});
		test('tabbing past Theme leaves its closed choices out of the tab order', async ({ page }) => {
			await page.goto('/stats');
			const picker = page.locator('header .dropdown');
			await picker.getByLabel('Theme', { exact: true }).focus();
			await page.keyboard.press('Tab');
			if (width >= 1280) {
				await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeFocused();
				await page.keyboard.press('Tab');
			}
			await expect(picker).not.toHaveAttribute('open');
			await expect(picker.locator('ul')).toBeHidden();
			await expect(page.locator('main :focus')).toHaveCount(1);
		});
		for (const path of ['/', '/stats']) {
			test(`${path} has one on-screen theme control without a menu button`, async ({ page }) => {
				await page.goto(path);
				if (path === '/')
					await expect(page.getByRole('combobox', { name: 'Session', exact: true })).toBeVisible();
				await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
				const theme = page.getByLabel('Theme', { exact: true });
				await expect(theme).toHaveCount(1);
				await expect(theme).toBeInViewport({ ratio: 1 });
				await theme.click();
				await expect(page.locator('header .dropdown ul')).toBeInViewport({ ratio: 1 });
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
					width
				);
			});
		}
	});
}

test.describe('five tabs at 320px', () => {
	test.use({ viewport: { width: 320, height: 640 } });
	test('fit beside each other and mark More', async ({ page }) => {
		const handle = `tabs_${Math.random().toString(36).slice(2, 8)}`;
		const login = await page.request.post('/api/test/login', {
			data: { email: `${handle}@test.invalid`, name: 'Tabs', handle }
		});
		expect(login.ok()).toBe(true);
		await page.goto('/leaderboards/records');
		const nav = page.getByRole('navigation', { name: 'Tabs' });
		await expect(nav.locator('a, button')).toHaveText(['Timer', 'Solves', 'Stats', 'Algs', 'More']);
		await expect(nav.locator('[aria-current="page"]')).toHaveText('More');
		for (const tab of await nav.locator('a, button').all()) {
			await expect(tab).toBeInViewport({ ratio: 1 });
			expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		}
		await expectNoSideways(page);
	});
});

for (const id of ['light', 'dark']) {
	test(`built-in ${id} theme persists through reload`, async ({ page }) => {
		await page.goto('/privacy');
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
