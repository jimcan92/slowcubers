import { expect, test, type Page } from '@playwright/test';
import { AFTER_STOP, isPhone, showSolves, tabs } from './helpers.ts';

const time = (page: Page) => page.getByTestId('time');
const label = (page: Page) => page.getByTestId('phase-label');
const badge = (page: Page) => page.getByTestId('records');

async function open(page: Page) {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false, preview: false })
		)
	);
	await page.clock.install();
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	const t = await page.evaluate(() => Date.now());
	await page.clock.pauseAt(t + 1000);
}

async function start(page: Page) {
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
}

async function solve(page: Page, ms: number) {
	await start(page);
	await page.clock.runFor(ms);
	await page.keyboard.press('KeyS');
	await expect(label(page)).toHaveText(/^Done/);
	await page.clock.runFor(AFTER_STOP);
}

/** The top of the time, once it no longer glides or pops. */
async function restingY(page: Page) {
	await time(page).evaluate(async (el) => {
		const moving = document
			.getAnimations()
			.filter((a) => (a.effect as KeyframeEffect).target?.contains(el));
		await Promise.allSettled(moving.map((a) => a.finished));
	});
	return (await time(page).boundingBox())!.y;
}

async function expectNoOverflow(page: Page) {
	expect(
		await page.evaluate(() => {
			const d = document.documentElement;
			return [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight];
		})
	).toEqual([0, 0]);
}

test('a faster solve is celebrated, and +2 takes the PB away', async ({ page }) => {
	await open(page);
	await solve(page, 10_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await expect(badge(page)).toHaveCount(0);
	const home = await restingY(page);

	await solve(page, 9000);
	await expect(badge(page)).toHaveText('PB single');
	await expect(time(page)).toHaveClass(/text-success/);
	await expect(page.getByTestId('pb-burst')).toHaveCount(1);
	await expect(page.getByTestId('announce')).toHaveText('Time 9.00 New PB: single');
	await expectNoOverflow(page);
	await page.clock.runFor(1100);
	await expect(page.getByTestId('pb-burst')).toHaveCount(0);
	await expect(badge(page)).toBeVisible();
	expect(Math.abs((await restingY(page)) - home)).toBeLessThanOrEqual(1);

	const plus2 = page.getByRole('button', { name: '+2', exact: true });
	await plus2.click();
	await expect(time(page)).toHaveText('11.00+');
	await expect(badge(page)).toHaveCount(0);
	await expect(time(page)).not.toHaveClass(/text-success/);
	expect(Math.abs((await restingY(page)) - home)).toBeLessThanOrEqual(1);

	// Back to a PB, without the show.
	await plus2.click();
	await expect(badge(page)).toBeVisible();
	await expect(page.getByTestId('pb-burst')).toHaveCount(0);

	await showSolves(page);
	await expect(page.getByRole('button', { name: /^Solve 2: 9\.00, PB: single/ })).toBeVisible();
});

test('the next solve can start during the celebration', async ({ page }) => {
	await open(page);
	await solve(page, 10_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await solve(page, 9000);
	await expect(page.getByTestId('pb-burst')).toHaveCount(1);
	await start(page);
	await expect(page.getByTestId('pb-burst')).toHaveCount(0);
	await expect(badge(page)).toHaveCount(0);
	await page.clock.runFor(12_000);
	await page.keyboard.press('KeyS');
	await expect(time(page)).toHaveText('12.00');
	await expect(badge(page)).toHaveCount(0);
});

test('a new session: a session best is quieter, beating the old record is a PB', async ({
	page
}) => {
	await open(page);
	await solve(page, 10_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await showSolves(page);
	await page.getByRole('button', { name: 'New session' }).click();
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page.getByTestId('empty')).toBeVisible();
	if (isPhone(page)) {
		await tabs(page).getByRole('link', { name: 'Timer' }).click();
		await page.clock.runFor(50);
	}

	await solve(page, 13_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await expect(badge(page)).toHaveCount(0);
	await solve(page, 12_000);
	await expect(badge(page)).toHaveText('Session best single');
	await expect(page.getByTestId('pb-burst')).toHaveCount(0);
	await solve(page, 9000);
	await expect(badge(page)).toHaveText('PB single');
	await expect(page.getByTestId('pb-burst')).toHaveCount(1);
});

test('a reload does not celebrate', async ({ page }) => {
	await open(page);
	await solve(page, 10_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await solve(page, 9000);
	await expect(badge(page)).toBeVisible();
	await page.clock.resume();
	await page.reload();
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible({ timeout: 30_000 });
	await expect(badge(page)).toHaveCount(0);
	await expect(time(page)).toHaveText('0.00');
});

test('reduced motion: colour and badge only', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page);
	await solve(page, 10_000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await solve(page, 9000);
	await expect(badge(page)).toBeVisible();
	await expect(page.getByTestId('pb-burst')).toBeHidden();
});
