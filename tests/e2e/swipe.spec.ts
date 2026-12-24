import { expect, test, type Page } from '@playwright/test';
import { isPhone, panel, tabs } from './helpers.ts';

type At = { x: number; y: number };

/** One finger, as real touches: the browser makes the pointer events, scrolls and clicks itself. */
async function drag(page: Page, from: At, to: At) {
	const cdp = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: At[]) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
	const steps = 8;
	await send('touchStart', [from]);
	for (let i = 1; i <= steps; i++) {
		const part = i / steps;
		await send('touchMove', [
			{ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }
		]);
	}
	await send('touchEnd', []);
	await cdp.detach();
}

/** Across the middle of the page, or at the height given. */
async function swipe(page: Page, way: 'left' | 'right', y?: number) {
	const { width, height } = page.viewportSize()!;
	const [right, left] = [width * 0.8, width * 0.2];
	y ??= height / 2;
	await drag(
		page,
		{ x: way === 'left' ? right : left, y },
		{ x: way === 'left' ? left : right, y: y + 10 }
	);
}

const pad = (page: Page) => page.locator('[data-phase]');

async function padY(page: Page) {
	const box = (await pad(page).boundingBox())!;
	return box.y + box.height / 2;
}

async function open(page: Page, inspection = true) {
	await page.addInitScript(
		(value) => localStorage.setItem('slowcubers:timer-settings', value),
		JSON.stringify({ inspection, sound: false })
	);
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(({ page }) => {
	test.skip(!isPhone(page), 'touch screens only');
});

test('swiping goes through the tabs and back', async ({ page }) => {
	await open(page);
	await swipe(page, 'left');
	await expect(panel(page)).toBeVisible();
	await swipe(page, 'left');
	await expect(page).toHaveURL(/\/stats$/);
	await expect(page.getByRole('link', { name: 'Go to the timer' })).toBeVisible();
	// Nothing stays behind that would move the timer or widen the page.
	await expect(page.locator('main')).toHaveCSS('transform', 'none');
	expect(
		await page.evaluate(() => {
			const d = document.documentElement;
			return d.scrollWidth - d.clientWidth;
		})
	).toBe(0);
	await swipe(page, 'left');
	await expect(page).toHaveURL(/\/algs$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Algorithms' })).toBeVisible();
	await swipe(page, 'left');
	await expect(page).toHaveURL(/\/leaderboards\/official$/);
	// From the intro: the event field in the middle of a small screen keeps its touches.
	await expect(
		page.getByRole('heading', { level: 1, name: 'Official WCA rankings' })
	).toBeVisible();
	const intro = page.getByText(/^Philippine rankings from the World Cube Association results/);
	const box = (await intro.boundingBox())!;

	await swipe(page, 'right', box.y + box.height / 2);
	await expect(page).toHaveURL(/\/algs$/);
	// The swipe crossed the cases, which open when tapped.
	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await swipe(page, 'right');
	await expect(page).toHaveURL(/\/stats$/);
	await swipe(page, 'right');
	await expect(page).toHaveURL(/\/$/);
	await expect(panel(page)).toBeVisible();
	await swipe(page, 'right');
	await expect(panel(page)).toBeHidden();
	await expect(pad(page)).toBeVisible();

	// Timer is the first tab: no wrap-around.
	await swipe(page, 'right');
	await expect(pad(page)).toHaveAttribute('data-phase', 'idle');
	await expect(page).toHaveURL(/\/$/);
	await expect(panel(page)).toBeHidden();
});

for (const inspection of [true, false]) {
	test(`a swipe on the timer does not start it (inspection ${inspection ? 'on' : 'off'})`, async ({
		page
	}) => {
		await open(page, inspection);
		const entries = await page.evaluate(() => history.length);
		await swipe(page, 'left', await padY(page));
		await expect(panel(page)).toBeVisible();
		await expect(pad(page)).toHaveAttribute('data-phase', 'idle');
		await expect(tabs(page)).toBeVisible();
		expect(await page.evaluate(() => history.length)).toBe(entries);
		await expect(page.getByTestId('empty')).toBeVisible();
	});
}

test('no swiping during the inspection', async ({ page }) => {
	await open(page);
	await pad(page).tap();
	await expect(pad(page)).toHaveAttribute('data-phase', 'inspecting');
	await swipe(page, 'left', await padY(page));
	await expect(pad(page)).toHaveAttribute('data-phase', /inspecting|running/);
	await expect(panel(page)).toBeHidden();
});

test('a vertical drag scrolls and does not change the tab', async ({ page }) => {
	const handle = `swipe_${Math.random().toString(36).slice(2, 8)}`;
	const login = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: 'Swiper', handle }
	});
	expect(login.ok()).toBe(true);
	await open(page);
	await tabs(page).getByRole('link', { name: 'Me', exact: true }).click();
	await expect(page).toHaveURL(/\/me\/settings$/);
	const title = page.getByRole('heading', { level: 1, name: 'Settings' });
	await expect(title).toBeVisible();
	const { width, height } = page.viewportSize()!;
	await drag(page, { x: width / 2, y: height * 0.7 }, { x: width / 2 - 40, y: height * 0.3 });
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
	await page.waitForTimeout(300);
	await expect(page).toHaveURL(/\/me\/settings$/);
	// The same page does swipe. From the handle at its top, as fields keep their touches.
	await expect(async () => {
		// The scroll may still glide on, on a busy machine: until it rests at the top.
		await page.evaluate(() => scrollTo(0, 0));
		await page.waitForTimeout(200);
		expect(await page.evaluate(() => scrollY)).toBe(0);
	}).toPass();
	const box = (await page.getByText(`@${handle}`, { exact: true }).boundingBox())!;
	await swipe(page, 'right', box.y + box.height / 2);
	await expect(page).toHaveURL(/\/leaderboards\/official$/);
});

test('a touch from the side of the screen is left to the system', async ({ page }) => {
	await open(page);
	const { width } = page.viewportSize()!;
	const box = (await page.getByTestId('scramble').boundingBox())!;
	const y = box.y + box.height / 2;
	await drag(page, { x: width - 5, y }, { x: width * 0.2, y });
	await page.waitForTimeout(300);
	await expect(panel(page)).toBeHidden();
	await swipe(page, 'left', y);
	await expect(panel(page)).toBeVisible();
	// The swipe started on the scramble, which opens larger when tapped.
	await expect(page.locator('dialog[open]')).toHaveCount(0);
});
