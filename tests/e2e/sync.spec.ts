import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { showSolves } from './helpers.ts';

function account(project: string, prefix = 'sync') {
	const tag = project.replace(/[^a-z0-9]/g, '').slice(0, 12);
	return {
		email: `${prefix}-${tag}@test.invalid`,
		name: 'Sync Tester',
		handle: `${prefix}_${tag}`,
		ageBracket: '18_plus'
	};
}

async function login(request: APIRequestContext, project: string, prefix?: string) {
	const res = await request.post('/api/test/login', { data: account(project, prefix) });
	expect(res.ok()).toBe(true);
}

/** Whether IndexedDB has a solve made since `start`. */
function savedSince(page: Page, start: number): Promise<boolean> {
	return page.evaluate(async (start) => {
		const done = <T>(req: IDBRequest<T>) =>
			new Promise<T>((resolve, reject) => {
				req.onsuccess = () => resolve(req.result);
				req.onerror = () => reject(req.error);
			});
		for (const { name } of await indexedDB.databases()) {
			if (!name || !/^slowcubers(-user-|$)/.test(name)) continue;
			const db = await done(indexedDB.open(name));
			try {
				const solves = await done(db.transaction('solves').objectStore('solves').getAll());
				if (solves.some((s: { createdAt: number }) => s.createdAt >= start)) return true;
			} finally {
				db.close();
			}
		}
		return false;
	}, start);
}

async function solveOnce(page: Page): Promise<string> {
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	const start = await page.evaluate(() => Date.now());
	await page.keyboard.down('Space');
	await page.waitForTimeout(400);
	await page.keyboard.up('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await page.waitForTimeout(700);
	await page.keyboard.press('KeyS');
	await expect(page.getByTestId('phase-label')).toHaveText(/^Done/);
	// Leaving the page before the solve is saved would lose it.
	await expect.poll(() => savedSince(page, start)).toBe(true);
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

test('an offline solve syncs once back online, and deleting it reaches another device', async ({
	page,
	context,
	browser
}, info) => {
	test.setTimeout(90_000);
	// Its own account, so the two solve lists hold only this solve.
	const prefix = 'off';
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	await login(page.request, info.project.name, prefix);
	const firstSync = page.waitForResponse((r) => r.url().includes('/api/solves/deletions?'));
	await page.goto('/');
	await firstSync;
	// The scrambler must be loaded before the connection goes.
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });

	const requests: string[] = [];
	page.on('request', (r) => {
		if (r.url().includes('/api/solves')) requests.push(r.url());
	});
	await context.setOffline(true);
	const shown = await solveOnce(page);
	// Longer than the 2 s delay after a change.
	await page.waitForTimeout(3_000);
	expect(requests).toEqual([]);

	const pushed = page.waitForResponse((r) => r.url().endsWith('/api/solves/sync') && r.ok());
	await context.setOffline(false);
	await pushed;

	const other = await browser.newContext();
	try {
		await login(other.request, info.project.name, prefix);
		const page2 = await other.newPage();
		await page2.goto('/');
		await showSolves(page2);
		const list2 = page2.getByTestId('recent-solves').locator('li');
		await expect(list2).toHaveCount(1, { timeout: 15_000 });
		await expect(list2).toContainText(shown);

		const deleted = page.waitForResponse((r) => r.url().endsWith('/api/solves/delete') && r.ok());
		await page
			.getByRole('group', { name: 'Last solve' })
			.getByRole('button', { name: 'Delete' })
			.click();
		await page.getByRole('button', { name: 'Delete solve', exact: true }).click();
		await deleted;

		// Coming back online makes the second device sync at once.
		await other.setOffline(true);
		await other.setOffline(false);
		await expect(list2).toHaveCount(0, { timeout: 15_000 });
	} finally {
		await other.close();
	}
});

test('accounts on one browser never share solves', async ({ page, context }, info) => {
	test.setTimeout(120_000);
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	const list = page.getByTestId('recent-solves').locator('li');
	const onServer = async () => {
		const res = await page.request.get('/api/solves?since=0');
		return ((await res.json()) as { solves: unknown[] }).solves.length;
	};

	// Made logged out: goes to A.
	await page.goto('/');
	await solveOnce(page);
	await login(page.request, info.project.name, 'sepa');
	await page.goto('/');
	await expect.poll(onServer, { timeout: 15_000 }).toBe(1);

	// A solves offline, then is logged out before it could sync.
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await context.setOffline(true);
	await solveOnce(page);
	await context.clearCookies();
	await context.setOffline(false);
	await page.goto('/');
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();

	await login(page.request, info.project.name, 'sepb');
	const synced = page.waitForResponse((r) => r.url().includes('/api/solves/deletions?') && r.ok());
	await page.goto('/');
	await synced;
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();
	expect(await onServer()).toBe(0);

	await context.clearCookies();
	await login(page.request, info.project.name, 'sepa');
	await page.goto('/');
	await showSolves(page);
	await expect(list).toHaveCount(2);
	await expect.poll(onServer, { timeout: 15_000 }).toBe(2);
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
