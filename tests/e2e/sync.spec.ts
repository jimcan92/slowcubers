import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { showSolves } from './helpers.ts';

function account(project: string) {
	const tag = project.replace(/[^a-z0-9]/g, '').slice(0, 12);
	return {
		email: `sync-${tag}@test.invalid`,
		name: 'Sync Tester',
		handle: `sync_${tag}`,
		ageBracket: '18_plus'
	};
}

async function login(request: APIRequestContext, project: string) {
	const res = await request.post('/api/test/login', { data: account(project) });
	expect(res.ok()).toBe(true);
}

async function solveOnce(page: Page): Promise<string> {
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.waitForTimeout(400);
	await page.keyboard.up('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await page.waitForTimeout(700);
	await page.keyboard.press('KeyS');
	await expect(page.getByTestId('phase-label')).toHaveText(/^Done/);
	return (await page.getByTestId('time').innerText()).trim();
}

test('a solve syncs to the server and another device pulls it', async ({ page, browser }, info) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	await login(page.request, info.project.name);
	await page.goto('/');
	const shown = await solveOnce(page);

	let clientId = '';
	await expect
		.poll(
			async () => {
				const res = await page.request.get('/api/solves?since=0');
				if (!res.ok()) return 0;
				const body = (await res.json()) as { solves: { clientId: string; timeMs: number }[] };
				// The timer truncates to centiseconds (WCA), so compare the same way.
				const match = body.solves.find(
					(s) => (Math.floor(s.timeMs / 10) / 100).toFixed(2) === shown
				);
				clientId = match?.clientId ?? '';
				return clientId !== '';
			},
			{ timeout: 15_000 }
		)
		.toBe(true);
	expect(clientId).not.toBe('');

	const other = await browser.newContext();
	try {
		await login(other.request, info.project.name);
		const page2 = await other.newPage();
		await page2.goto('/');
		await showSolves(page2);
		await expect(page2.getByTestId('recent-solves')).toContainText(shown, { timeout: 15_000 });
	} finally {
		await other.close();
	}
});

test('logged out: no sync requests and no paused indicator', async ({ page }) => {
	const calls: string[] = [];
	page.on('request', (r) => {
		if (r.url().includes('/api/solves')) calls.push(r.url());
	});
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.waitForTimeout(500);
	expect(calls).toEqual([]);
	await expect(page.getByTestId('sync-paused')).toHaveCount(0);
});

test('notice parameter shows a toast and is removed from the URL', async ({ page }) => {
	await page.goto('/?notice=under13');
	await expect(page.getByText(/must be 13 or older/)).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
	await page.goto('/login?notice=signed_out_everywhere');
	await expect(page.getByText("You've been logged out on all devices.")).toBeVisible();
	await expect(page).toHaveURL(/\/login$/);
});

test('CSRF: a cross-site form POST is refused', async ({ request }) => {
	const res = await request.post('/welcome', {
		headers: {
			origin: 'https://evil.example',
			'content-type': 'application/x-www-form-urlencoded'
		},
		data: 'handle=evil&displayName=Evil'
	});
	expect(res.status()).toBe(403);
});

test("Meta's data-deletion callback is not blocked by the CSRF check", async ({ request }) => {
	const res = await request.post('/api/facebook/data-deletion', {
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		data: 'signed_request=not.a-valid-signed-request'
	});
	expect(res.status()).not.toBe(403);
	// playwright.config.ts sets FACEBOOK_CLIENT_SECRET, so a bad signature must be a 400.
	expect(res.status()).toBe(400);
});
