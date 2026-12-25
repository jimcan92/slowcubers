import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone, moreRow } from './helpers.ts';

async function login(page: Page, role: 'member' | 'admin' = 'member') {
	const handle = `more_${Math.random().toString(36).slice(2, 8)}`;
	const res = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: 'Ana Cruz', handle, role }
	});
	expect(res.ok()).toBe(true);
	return handle;
}

const card = (page: Page, name: string) =>
	page
		.locator('main')
		.getByRole('listitem')
		.filter({ has: page.getByRole('link', { name, exact: true }) });

test('logged out: a card opens its page, wherever it is pressed', async ({ page }) => {
	for (const [name, path] of [
		['Rankings', '/leaderboards/official'],
		['3D cube', '/cube']
	]) {
		await page.goto('/more');
		await expect(moreRow(page, name)).toBeVisible({ timeout: 30_000 });
		const { width, height } = (await card(page, name).boundingBox())!;
		// The corner, away from the label.
		await card(page, name).click({ position: { x: width - 8, y: height - 8 } });
		await expect(page).toHaveURL(new RegExp(`${path}$`));
	}
});

test('My profile has the 3x3 best of this device', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	await login(page);
	await page.goto('/more');
	await expect(card(page, 'My profile')).toContainText('Your public page', { timeout: 30_000 });
	const { height } = (await card(page, 'My profile').boundingBox())!;

	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.waitForTimeout(400);
	await page.keyboard.up('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await page.waitForTimeout(500);
	await page.keyboard.press('KeyS');
	await expect(page.getByTestId('phase-label')).toHaveText(/^Done/);
	const time = (await page.getByTestId('time').innerText()).trim();

	// Within the app, so the page does not close before the solve is saved.
	if (isPhone(page)) {
		await page.getByRole('link', { name: 'More', exact: true }).click();
	} else {
		await page.waitForTimeout(500);
		await page.goto('/more');
	}
	await expect(card(page, 'My profile')).toContainText(`3x3 best ${time}`);
	expect((await card(page, 'My profile').boundingBox())!.height).toBe(height);
});

test('the cards fit small screens', async ({ page, hasTouch }) => {
	await login(page);
	for (const [width, height] of [
		[320, 568],
		[360, 640],
		[640, 360]
	]) {
		await page.setViewportSize({ width, height });
		await page.goto('/more');
		await expect(card(page, 'My profile')).toContainText('Your public page', { timeout: 30_000 });
		await expectNoSideways(page);
	}
	await page.setViewportSize({ width: 360, height: 640 });
	// The account starts on the first screen.
	await expect(card(page, 'My profile')).toBeInViewport({ ratio: 1 });
	const rankings = (await card(page, 'Rankings').boundingBox())!;
	// The two-hand timer is only offered on touch screens. Without it the cube has the whole row.
	const [cube, beside] = [
		(await card(page, '3D cube').boundingBox())!,
		(await card(page, hasTouch ? 'Two-hand timer' : '3D cube').boundingBox())!
	];
	expect(cube.y).toBe(beside.y);
	expect(rankings.width).toBeCloseTo(beside.x + beside.width - cube.x, 0);
});

test('the two-hand timer has a card on touch screens, and no row of cards has a gap', async ({
	page,
	hasTouch
}) => {
	await page.goto('/more');
	await expect(card(page, '3D cube')).toBeVisible({ timeout: 30_000 });
	await expect(card(page, 'Two-hand timer')).toHaveCount(hasTouch ? 1 : 0);
	for (const role of [undefined, 'member', 'admin'] as const) {
		if (role) await login(page, role);
		for (const [width, height] of [
			[320, 568],
			[640, 360],
			[1280, 800]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/more');
			await expect(card(page, '3D cube')).toBeVisible({ timeout: 30_000 });
			await expect(page.locator('main ul')).toHaveCount(role ? 2 : 1);
			await expect(card(page, 'App usage')).toHaveCount(role === 'admin' ? 1 : 0);
			await expectNoSideways(page);
			const ends = await page.locator('main ul').evaluateAll((lists) =>
				lists.flatMap((ul) => {
					const right = new Map<number, number>();
					for (const li of ul.children) {
						const r = li.getBoundingClientRect();
						right.set(r.top, Math.max(right.get(r.top) ?? 0, r.right));
					}
					const end = ul.getBoundingClientRect().right;
					return [...right.values()].map((r) => Math.round(end - r));
				})
			);
			expect(ends.every((gap) => gap === 0)).toBe(true);
		}
	}
});
