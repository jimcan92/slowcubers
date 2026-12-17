import { expect, test, type Page } from '@playwright/test';

const SETTINGS = 'slowcubers:timer-settings';

async function open(page: Page, { inspection = true } = {}) {
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[SETTINGS, JSON.stringify({ inspection, sound: false, preview: false })]
	);
	await page.clock.install();
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	// Freeze time: from here on only runFor() moves the clock.
	const t = await page.evaluate(() => Date.now());
	await page.clock.pauseAt(t + 1000);
}

const time = (page: Page) => page.getByTestId('time');
const label = (page: Page) => page.getByTestId('phase-label');

/** Open the "<Event> solves" collapse (closed by default). A pointer click leaves no focus on it. */
async function showSolves(page: Page) {
	const panel = page.getByTestId('solves-panel');
	if (await panel.evaluate((el) => (el as HTMLDetailsElement).open)) return;
	await panel.locator('summary').click();
	await expect(panel).toHaveAttribute('open');
}

for (const action of ['close drawer', 'choose theme']) {
	test(`Space starts the timer after a pointer ${action}`, async ({ page }) => {
		await page.addInitScript(() =>
			localStorage.setItem(
				'slowcubers:timer-settings',
				JSON.stringify({ inspection: false, sound: false, preview: false })
			)
		);
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		if (action === 'close drawer') {
			await page.getByRole('button', { name: 'Open menu' }).click();
			const close = page.getByRole('button', { name: 'Close menu', exact: true });
			await expect(close).toBeFocused();
			await close.click();
			await expect(page.locator('.drawer-content')).not.toHaveAttribute('inert');
		} else {
			await page.getByLabel('Theme', { exact: true }).click();
			await page.getByRole('button', { name: 'SlowCubers Dark', exact: true }).click();
		}
		await page.keyboard.down('Space');
		await expect(label(page)).toHaveText('Release to start');
		await page.keyboard.up('Space');
		await expect(label(page)).toHaveText('Solving');
		await page.keyboard.press('KeyS');
	});
}

test('phone timer is large and a long penalized result fits', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await open(page, { inspection: false });
	await expect(time(page)).toHaveCSS('font-size', '72px');
	await keyboardSolve(page, 752560);
	await page.getByRole('button', { name: '+2', exact: true }).click();
	await expect(time(page)).toHaveText('12:34.56+');
	const bounds = await time(page).boundingBox();
	expect(bounds).not.toBeNull();
	expect(bounds!.x).toBeGreaterThanOrEqual(0);
	expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(360);
});

/** Hold Space 0.3 s, release, solve for `ms`, stop with another key. */
async function keyboardSolve(page: Page, ms: number) {
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await expect(label(page)).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await page.clock.runFor(ms);
	await page.keyboard.press('KeyS');
	await expect(label(page)).toHaveText(/^Done/);
}

test('hold, solve 2 s, stop: shows 2.00, saves and survives a reload', async ({ page }) => {
	await open(page, { inspection: false });
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();
	await expect(page.getByTestId('scramble')).not.toHaveText('');

	await page.keyboard.down('Space');
	await page.clock.runFor(299);
	await expect(label(page)).toHaveText('Hold…');
	await page.keyboard.up('Space');
	await expect(label(page)).not.toHaveText('Solving');

	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
	// The live region stays quiet while the timer runs.
	await expect(page.getByTestId('announce')).toHaveText('');
	await page.clock.runFor(1234);
	// The running display updates once per animation frame, so it may trail by one frame.
	const shown = Number(await time(page).innerText()) * 1000;
	expect(Math.abs(shown - 1234)).toBeLessThanOrEqual(30);
	await page.clock.runFor(766);
	await page.keyboard.press('KeyS');

	await expect(time(page)).toHaveText('2.00');
	await expect(page.getByTestId('announce')).toHaveText('Time 2.00');
	await expect(page.getByTestId('recent-solves')).toContainText('2.00');

	await page.reload();
	await showSolves(page);
	await expect(page.getByTestId('recent-solves')).toContainText('2.00');
});

test('hide time while solving: no digits while running, final time after the stop', async ({
	page
}) => {
	await open(page, { inspection: false });
	const gear = page.getByRole('button', { name: 'Timer settings' });
	await gear.click();
	const dialog = page.getByRole('dialog', { name: 'Timer settings' });
	await expect(dialog).toBeVisible();
	const toggle = dialog.getByRole('checkbox', { name: 'Hide time while solving' });
	await expect(toggle).not.toBeChecked();
	await toggle.check();
	// A pointer close must not leave focus on the gear, so Space starts the timer.
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
	await expect(gear).not.toBeFocused();
	expect(
		JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SETTINGS)) ?? '{}')
	).toMatchObject({ hideTime: true });

	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
	await page.clock.runFor(1500);
	await expect(time(page)).toHaveText('Solving');
	await expect(time(page)).not.toHaveText(/\d/);
	await expect(page.getByTestId('announce')).toHaveText('');
	await page.clock.runFor(500);
	await page.keyboard.press('KeyS');
	await expect(time(page)).toHaveText('2.00');
	await expect(page.getByTestId('announce')).toHaveText('Time 2.00');
});

test('inspection: 8 and 12 second cues, +2 and DNF at the boundaries', async ({ page }) => {
	await open(page);

	await page.keyboard.down('Space');
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Inspecting 15');
	// The display renders on animation frames (~16 ms), so step just past each boundary.
	await page.clock.runFor(8050);
	await expect(page.getByTestId('warning')).toHaveText('8 seconds');
	await page.clock.runFor(4000);
	await expect(page.getByTestId('warning')).toHaveText('12 seconds');
	await page.clock.runFor(3150);
	await expect(time(page)).toHaveText('+2');
	// Still inspecting (scramble hidden), so hold to start directly.
	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await expect(label(page)).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await page.clock.runFor(1000);
	await page.keyboard.press('KeyS');
	await expect(label(page)).toHaveText(/^Done/);
	await expect(time(page)).toHaveText('3.00+');

	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.keyboard.up('Space');
	await page.clock.runFor(17_050);
	await expect(time(page)).toHaveText('DNF');
	await showSolves(page);
	await expect(page.getByTestId('recent-solves')).toContainText('DNF');
});

test('Escape cancels inspection', async ({ page }) => {
	await open(page);
	await page.keyboard.down('Space');
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Inspecting 15');
	await page.keyboard.press('Escape');
	await expect(time(page)).toHaveText('0.00');
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();
});

test('touch: tap and hold the timer area', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel7', 'touch flow runs on the Pixel 7 project');
	await open(page, { inspection: false });
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();
	await expect(label(page)).toHaveText('Tap and hold to start');
	const pad = page.getByTestId('time').locator('xpath=..');
	const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true, bubbles: true };
	await pad.dispatchEvent('pointerdown', touch);
	await page.clock.runFor(300);
	await expect(label(page)).toHaveText('Release to start');
	await pad.dispatchEvent('pointerup', touch);
	await page.clock.runFor(1500);
	await pad.dispatchEvent('pointerdown', touch);
	await pad.dispatchEvent('pointerup', touch);
	await expect(time(page)).toHaveText('1.50');
	await expect(page.getByTestId('empty')).toBeHidden();
	await expect(page.getByTestId('recent-solves')).toContainText('1.50');
});

test('switching the event changes the scramble', async ({ page }) => {
	await open(page);
	const before = await page.getByTestId('scramble').innerText();
	await page.getByLabel('Event').selectOption('222');
	await expect(page.getByTestId('scramble')).not.toHaveText(before, { timeout: 30_000 });
	await expect(page.getByTestId('scramble')).toBeVisible();
	const moves = (await page.getByTestId('scramble').innerText()).trim().split(/\s+/);
	expect(moves.length).toBeLessThan(15);
});

test('/stats shows Ao5 after 5 solves', async ({ page }) => {
	await open(page, { inspection: false });
	for (const ms of [10_000, 11_000, 12_000, 13_000, 14_000]) await keyboardSolve(page, ms);
	// Wait for the last IndexedDB write before leaving the page.
	await showSolves(page);
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(5);
	await page.goto('/stats');
	const ao5 = page.locator('[data-stat="Ao5"]');
	await expect(ao5).toContainText('12.00');
	await expect(page.getByTestId('solve-list').locator('tbody tr')).toHaveCount(5);
});

test('keyboard only: timer and stats with Tab, Space and Enter', async ({ page }) => {
	await open(page, { inspection: false });
	await keyboardSolve(page, 4321);
	await expect(time(page)).toHaveText('4.32');
	// Counted while the solves collapse stays closed: no pointer in this test.
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(1);

	await page.goto('/stats');
	await expect(page.getByTestId('solve-list')).toBeVisible();
	const edit = page.getByRole('button', { name: /^Edit solve 1/ });
	for (let i = 0; i < 40 && !(await edit.evaluate((el) => el === document.activeElement)); i++) {
		await page.keyboard.press('Tab');
	}
	await expect(edit).toBeFocused();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Edit solve' });
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Control+A');
	await page.keyboard.type('5.55');
	await page.keyboard.press('Enter');
	await expect(dialog).toBeHidden();
	await expect(page.getByTestId('solve-list')).toContainText('5.55');
	await expect(page.getByTestId('solve-list')).toContainText('manual');
});

test('offline: the timer loads and saves after one online visit', async ({ page, context }) => {
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });

	await context.setOffline(true);
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.evaluate(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false })
		)
	);
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });

	await page.keyboard.down('Space');
	await page.waitForTimeout(400);
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
	await page.waitForTimeout(300);
	await page.keyboard.press('KeyS');
	await showSolves(page);
	await expect(page.getByTestId('recent-solves')).toBeVisible();
	await context.setOffline(false);
});
