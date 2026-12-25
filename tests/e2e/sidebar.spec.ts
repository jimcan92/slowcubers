import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways, isPhone, panel } from './helpers';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Sidebar' });
const sidebar = (page: Page) => page.locator('header').filter({ has: nav(page) });
const link = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const collapse = (page: Page) => page.getByRole('button', { name: 'Collapse sidebar' });
const expand = (page: Page) => page.getByRole('button', { name: 'Expand sidebar' });
const widthOf = async (page: Page) => (await sidebar(page).boundingBox())!.width;

/** How visible the tooltip of the item around `name` is: 0 or 1 when it has settled. */
const tooltip = (page: Page, name: string) =>
	link(page, name).evaluate((a) => {
		const { opacity, content } = getComputedStyle(a.closest('li')!, '::before');
		return content === 'none' ? '0' : `${opacity} ${content}`;
	});

async function open(page: Page, width: number, height = 800) {
	await page.setViewportSize({ width, height });
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(({ page }) => {
	test.skip(isPhone(page), 'desktop only');
});

test('the timer is in the middle between the sidebar and the solves', async ({ page }) => {
	await open(page, 1280);
	for (const width of [1280, 1440, 1920]) {
		await page.setViewportSize({ width, height: 800 });
		await expect(collapse(page)).toBeVisible();
		await expect(panel(page)).toBeVisible();
		const middle = async () => {
			const box = (await page.getByTestId('time').boundingBox())!;
			return Math.abs(box.x + box.width / 2 - width / 2);
		};
		await expect.poll(middle).toBeLessThan(2);
		await expectNoSideways(page);
	}
});

test('collapses to icons, which a reload keeps, and expands again', async ({ page }) => {
	await open(page, 1280);
	await expect(collapse(page)).toHaveAttribute('aria-expanded', 'true');
	const full = await widthOf(page);
	await expect(link(page, 'Timer').getByText('Timer')).toBeInViewport({ ratio: 1 });

	await collapse(page).click();
	await expect(expand(page)).toHaveAttribute('aria-expanded', 'false');
	expect(await widthOf(page)).toBeLessThan(80);
	await link(page, 'Stats').click();
	await expect(page).toHaveURL(/\/stats$/);
	await expect(link(page, 'Stats')).toHaveAttribute('aria-current', 'page');
	await page.reload();
	await expect(expand(page)).toBeVisible();
	expect(await widthOf(page)).toBeLessThan(80);

	await expand(page).click();
	expect(await widthOf(page)).toBe(full);
	await page.reload();
	await expect(collapse(page)).toBeVisible();
});

test('has only icons at 1100 px, each with a tooltip', async ({ page }) => {
	await open(page, 1100);
	expect(await widthOf(page)).toBeLessThan(80);
	await expect(collapse(page)).toHaveCount(0);
	await expect(expand(page)).toHaveCount(0);
	expect(await tooltip(page, 'Stats')).toMatch(/^0/);
	await link(page, 'Timer').focus();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await expect(link(page, 'Stats')).toBeFocused();
	await expect.poll(() => tooltip(page, 'Stats')).toBe('1 "Stats"');
	await link(page, 'Algs').hover();
	await expect.poll(() => tooltip(page, 'Algs')).toBe('1 "Algs"');
	await expectNoSideways(page);
});

for (const width of [1024, 1280]) {
	test(`everything fits a low window (${width}x600)`, async ({ page, context }) => {
		await open(page, width, 600);
		await page.evaluate(() =>
			dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt() {} }))
		);
		await context.setOffline(true);
		await expect(sidebar(page).getByRole('button', { name: 'Offline' })).toBeVisible();
		await expect(sidebar(page).getByRole('button', { name: 'Install app' })).toBeVisible();
		for (const item of await sidebar(page).locator('a, button:visible, summary').all())
			await expect(item).toBeInViewport({ ratio: 1 });
		await sidebar(page).getByLabel('Theme', { exact: true }).click();
		await expect(sidebar(page).locator('details ul')).toBeInViewport({ ratio: 1 });
		await context.setOffline(false);
	});
}

test('hides during a solve, and nothing moves', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem('slowcubers:timer-settings', JSON.stringify({ inspection: false }))
	);
	await open(page, 1280);
	const pad = page.locator('[data-phase]');
	await expect(pad).toHaveAttribute('data-phase', 'idle');
	const before = await pad.boundingBox();
	await page.keyboard.down('Space');
	await page.waitForTimeout(700);
	await page.keyboard.up('Space');
	await expect(pad).toHaveAttribute('data-phase', 'running');
	await expect(sidebar(page)).toBeHidden();
	expect(await pad.boundingBox()).toEqual(before);
	await page.keyboard.press('Space');
	await expect(sidebar(page)).toBeVisible();
	// The next scramble is there now: its lines may round to another fraction of a pixel.
	const after = await pad.boundingBox();
	for (const side of ['x', 'y', 'width', 'height'] as const)
		expect(Math.abs(after![side] - before![side])).toBeLessThan(0.5);
});
