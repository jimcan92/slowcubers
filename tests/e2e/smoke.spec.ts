import { expect, test } from '@playwright/test';

test('health reports the database and memory', async ({ request }) => {
	const res = await request.get('/api/health');
	expect(res.ok()).toBe(true);
	const body = await res.json();
	expect(body).toMatchObject({ ok: true, db: 'up' });
	expect(typeof body.rss_mb).toBe('number');
	expect(res.headers()['x-robots-tag']).toBe('noindex, nofollow');
});

test('test login without a profile sends the user to /welcome', async ({ page }) => {
	const res = await page.request.post('/api/test/login', {
		data: { email: 'e2e-new@test.invalid', name: 'New Cuber' }
	});
	expect(res.ok()).toBe(true);
	const nav = await page.request.get('/', { maxRedirects: 0 });
	expect(nav.status()).toBe(303);
	expect(nav.headers()['location']).toBe('/welcome');
});
