import { expect, test, type Page } from '@playwright/test';
import { cubeState, drag, expectNoSideways, isPhone } from './helpers.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const cube = (page: Page) => page.getByTestId('cube');

async function open(page: Page) {
	await page.goto('/cube');
	await expect(page.getByRole('img', { name: '3D cube' })).toBeVisible({ timeout: 30_000 });
}

async function scramble(page: Page) {
	await button(page, 'Scramble').click();
	await expect(page.getByTestId('played')).toContainText('Scramble', { timeout: 30_000 });
	// It has ended when no move is marked any more.
	await expect(page.locator('[aria-current="step"]')).toHaveCount(0, { timeout: 15_000 });
	expect((await cubeState(page)).solved).toBe(false);
}

test('a scrambled cube is solved', async ({ page }) => {
	test.setTimeout(120_000);
	await open(page);
	await scramble(page);
	await button(page, 'Solve').click();
	await expect(page.getByTestId('played')).toContainText('Solution', { timeout: 30_000 });
	await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
	await expect.poll(async () => (await cubeState(page)).solved, { timeout: 60_000 }).toBe(true);
	await expect(button(page, 'Solve')).toBeDisabled();
});

test('the mouse turns a layer, and Undo takes it back', async ({ page }) => {
	test.skip(isPhone(page), 'phones have a finger');
	await open(page);
	const { state } = await cubeState(page);
	const box = (await cube(page).boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x - 100, y, { steps: 5 });
	await page.mouse.up();
	await expect.poll(async () => (await cubeState(page)).state).not.toBe(state);
	await button(page, 'Undo turn').click();
	await expect(button(page, 'Undo turn')).toBeDisabled();
	await expect.poll(async () => (await cubeState(page)).state).toBe(state);
});

test('dragging the cube turns a layer and never leaves the page', async ({ page }) => {
	test.skip(!isPhone(page), 'touch screens only');
	await open(page);
	const { state } = await cubeState(page);
	const box = (await cube(page).boundingBox())!;
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	await drag(page, middle, { x: middle.x - 100, y: middle.y });
	await expect.poll(async () => (await cubeState(page)).state).not.toBe(state);
	// Beside the cube, and down as for a refresh.
	await drag(page, { x: box.x + 40, y: box.y + 10 }, { x: box.x + 140, y: box.y + 10 });
	await drag(page, { x: box.x + 40, y: box.y + 10 }, { x: box.x + 40, y: box.y + 200 });
	await expect(page).toHaveURL(/\/cube$/);
	await button(page, 'Undo turn').click();
	await expect(button(page, 'Undo turn')).toBeDisabled();
	await expect.poll(async () => (await cubeState(page)).state).toBe(state);
});

for (const [name, width, height] of [
	['upright phone', 360, 640],
	['phone on its side', 800, 360],
	['desktop', 1280, 720]
] as const) {
	test(`everything fits a ${name}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await open(page);
		const overflow = () =>
			page
				.getByRole('region', { name: '3D cube' })
				.evaluate((el) => el.scrollHeight - el.clientHeight);
		expect(await overflow()).toBeLessThanOrEqual(0);
		const before = await cube(page).boundingBox();
		await scramble(page);
		expect(await overflow()).toBeLessThanOrEqual(0);
		expect(await cube(page).boundingBox()).toEqual(before);
		for (const label of ['Scramble', 'Solve', 'Undo turn', 'Reset cube']) {
			await expect(button(page, label)).toBeInViewport({ ratio: 1 });
		}
	});
}

test('nothing scrolls sideways at 320px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 568 });
	await open(page);
	await scramble(page);
	await expectNoSideways(page);
});

test('offline: the cube scrambles and solves after one online visit', async ({ page, context }) => {
	test.setTimeout(120_000);
	await page.goto('/');
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await context.setOffline(true);
	await open(page);
	await scramble(page);
	await button(page, 'Solve').click();
	await expect(page.getByTestId('played')).toContainText('Solution', { timeout: 30_000 });
});

test('desktop: the algorithms lead to the cube', async ({ page }) => {
	test.skip(isPhone(page), 'phones have it on More');
	await page.goto('/algs');
	await page.locator('main').getByRole('link', { name: '3D cube' }).click();
	await expect(page).toHaveURL(/\/cube$/);
	await expect(page.locator('main').getByRole('heading', { level: 1 })).toHaveText('3D cube');
});
