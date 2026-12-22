import { expect, test, type Page } from '@playwright/test';

const SETTINGS = 'slowcubers:timer-settings';

async function open(page: Page, { inspection = true, hideTime = false } = {}) {
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[SETTINGS, JSON.stringify({ inspection, hideTime, sound: false, preview: false })]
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

/** Phones switch pages with the tabs. Navigation needs timers, so a paused clock must move. */
async function tab(page: Page, name: 'Timer' | 'Solves', path: string) {
	const link = page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name });
	if (!(await link.isVisible())) return;
	await link.click();
	await expect
		.poll(async () => {
			await page.clock.runFor(50).catch(() => {});
			return new URL(page.url()).pathname;
		})
		.toBe(path);
}

/** Desktop shows the solves beside the timer; phones have a Solves tab. */
const showSolves = (page: Page) => tab(page, 'Solves', '/solves');

async function showTimer(page: Page) {
	await tab(page, 'Timer', '/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
}

for (const action of ['close scramble', 'choose theme']) {
	test(`Space starts the timer after a pointer ${action}`, async ({ page }) => {
		await page.addInitScript(() =>
			localStorage.setItem(
				'slowcubers:timer-settings',
				JSON.stringify({ inspection: false, sound: false, preview: false })
			)
		);
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		if (action === 'close scramble') {
			const scramble = page.getByTestId('scramble');
			await expect(scramble).toHaveAttribute('aria-haspopup', 'dialog');
			await scramble.click();
			const dialog = page.getByRole('dialog', { name: 'Scramble', exact: true });
			await expect(dialog).toBeVisible();
			await dialog.getByRole('button', { name: 'Close', exact: true }).click();
			await expect(dialog).toBeHidden();
			await expect(scramble).not.toBeFocused();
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
	await showTimer(page);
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
	await showSolves(page);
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
	await showTimer(page);
	await expect(label(page)).toHaveText('Tap and hold to start');
	const pad = page.locator('button', { has: page.getByTestId('time') });
	const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true, bubbles: true };
	await pad.dispatchEvent('pointerdown', touch);
	await page.clock.runFor(300);
	await expect(label(page)).toHaveText('Release to start');
	await pad.dispatchEvent('pointerup', touch);
	await page.clock.runFor(1500);
	await pad.dispatchEvent('pointerdown', touch);
	await pad.dispatchEvent('pointerup', touch);
	await expect(time(page)).toHaveText('1.50');
	await showSolves(page);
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
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();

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

for (const hideTime of [false, true]) {
	test(`the ${hideTime ? '"Solving" text' : 'time'} glides to the middle of the screen and back`, async ({
		page
	}) => {
		await open(page, { inspection: false, hideTime });
		const middle = async () => {
			const b = (await time(page).boundingBox())!;
			return b.x + b.width / 2;
		};
		const y = async () => (await time(page).boundingBox())!.y;
		const [homeX, homeY] = [await middle(), await y()];
		const width = await page.evaluate(() => innerWidth);
		await page.keyboard.down('Space');
		await page.clock.runFor(300);
		await page.keyboard.up('Space');
		await page.clock.runFor(1000);
		await expect.poll(async () => Math.abs((await middle()) - width / 2)).toBeLessThanOrEqual(1);
		await expect(page.locator('.glide')).toHaveCSS('transition-duration', '0.4s');
		await expect(page.getByRole('link', { name: 'Stats' })).toHaveCount(0);
		await page.keyboard.press('KeyS');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await expect.poll(async () => Math.abs((await middle()) - homeX)).toBeLessThanOrEqual(1);
		await expect.poll(async () => Math.abs((await y()) - homeY)).toBeLessThanOrEqual(1);
	});
}

test('Alt shortcuts edit the last solve, and never the keypress that stops the timer', async ({
	page
}) => {
	await open(page, { inspection: false });
	await keyboardSolve(page, 5000);
	await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
	await page.keyboard.press('Alt+2');
	await expect(time(page)).toHaveText('7.00+');
	await page.keyboard.press('Alt+3');
	await expect(time(page)).toHaveText('DNF');
	await page.keyboard.press('Alt+1');
	await expect(time(page)).toHaveText('5.00');

	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await expect(label(page)).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await page.clock.runFor(6000);
	await page.keyboard.press('Alt+3');
	await expect(time(page)).toHaveText('6.00');

	const last = page.getByRole('group', { name: 'Last solve' });
	await expect(last.getByRole('button', { name: 'DNF' })).toHaveAttribute('aria-pressed', 'false');
	await page.keyboard.press('Alt+z');
	await page.getByRole('button', { name: 'Undo' }).click();
	await showSolves(page);
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(2);
});

test('Space does not start the timer behind an open dialog', async ({ page }) => {
	await open(page, { inspection: false });
	await page.getByRole('button', { name: 'Timer settings' }).click();
	await expect(page.getByRole('dialog', { name: 'Timer settings' })).toBeVisible();
	await page.getByRole('heading', { name: 'Timer settings' }).click();
	await page.keyboard.down('Space');
	await page.clock.runFor(400);
	await page.keyboard.up('Space');
	await expect(label(page)).not.toHaveText('Solving');
});

test('the digits stay put whatever the length of the 3x3 scramble', async ({ page }) => {
	await open(page);
	const y = async () => (await time(page).boundingBox())!.y;
	const home = await y();
	const scramble = page.getByTestId('scramble');
	// Shortest and longest text TNoodle gives for 3x3, whatever this run's random scrambles are.
	for (const text of [Array(17).fill('R').join(' '), Array(21).fill("R'").join(' ')]) {
		await scramble.evaluate((el, t) => {
			const move = el.querySelector('span')!;
			el.replaceChildren(
				...t.split(' ').flatMap((m) => {
					const span = move.cloneNode() as HTMLElement;
					span.textContent = m;
					return [span, document.createTextNode(' ')];
				})
			);
		}, text);
		expect(Math.abs((await y()) - home)).toBeLessThanOrEqual(1);
	}
});

for (const event of ['333', '777', 'minx']) {
	test(`${event}: the scramble leaves the timer on a small phone`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 640 });
		await open(page);
		await page.getByLabel('Event').selectOption(event);
		await expect(page.getByTestId('scramble')).toHaveAttribute(
			'data-length',
			event === '333' ? 'short' : 'long',
			{ timeout: 30_000 }
		);
		await expect(time(page)).toBeInViewport({ ratio: 1 });
		const scramble = (await page.getByTestId('scramble').boundingBox())!;
		expect((await time(page).boundingBox())!.y).toBeGreaterThan(scramble.y + scramble.height);
		// No page scroll, in either direction.
		expect(
			await page.evaluate(() => {
				const d = document.documentElement;
				return [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight];
			})
		).toEqual([0, 0]);
	});
}

test('desktop session panel follows the timer on its right', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto('/');
	const timer = page.getByRole('region', { name: 'Timer', exact: true });
	const session = page.getByRole('complementary', { name: 'Session', exact: true });
	await expect(session).toBeVisible();
	const timerBounds = (await timer.boundingBox())!;
	const sessionBounds = (await session.boundingBox())!;
	expect(sessionBounds.x).toBeGreaterThanOrEqual(timerBounds.x + timerBounds.width);
	await expect(
		page.locator('section[aria-label="Timer"] + aside[aria-label="Session"]')
	).toHaveCount(1);
});

test('timer settings keeps the legal and source links reachable', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Timer settings', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Timer settings', exact: true });
	await expect(dialog).toBeVisible();
	const legal = dialog.getByRole('navigation', { name: 'Legal', exact: true });
	for (const [name, href] of [
		['Privacy', '/privacy'],
		['Kids privacy', '/privacy/kids'],
		['Terms', '/terms'],
		['Store rules', '/store-rules'],
		['Source code (AGPL-3.0)', 'https://github.com/jimcan92/slowcubers']
	]) {
		const link = legal.getByRole('link', { name, exact: true });
		await link.scrollIntoViewIfNeeded();
		await expect(link).toBeInViewport();
		await expect(link).toHaveAttribute('href', href);
	}
});
