import { expect, test, type Page } from '@playwright/test';
import {
	AFTER_STOP,
	expectNoSideways,
	hands,
	isPhone,
	openScrambleMenu,
	panel,
	showSolves,
	tabs
} from './helpers.ts';

const SETTINGS = 'slowcubers:timer-settings';

async function open(
	page: Page,
	{ inspection = true, hideTime = false, preview = false, scrambleSize = 'm' } = {}
) {
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[SETTINGS, JSON.stringify({ inspection, hideTime, sound: false, preview, scrambleSize })]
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

async function showTimer(page: Page) {
	if (isPhone(page)) {
		await tabs(page).getByRole('link', { name: 'Timer' }).click();
		await expect(panel(page)).toBeHidden();
		// The link also navigates, which needs timers: let the paused clock move.
		await page.clock.runFor(50);
	}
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
			const menu = await openScrambleMenu(page);
			await menu.getByRole('button', { name: 'Show larger' }).click();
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
	await page.clock.runFor(AFTER_STOP);
}

test('the tap that stops the timer does not open the stat under it', async ({ page }) => {
	test.skip(!isPhone(page), 'touch screens only');
	await open(page, { inspection: false });
	await keyboardSolve(page, 2000);
	const best = page.getByTestId('quick-stats').getByRole('button', { name: /^Best/ });
	await expect(best).toBeEnabled();
	const box = (await best.boundingBox())!;
	const tapBest = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);

	// The timer waits for the next scramble.
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await page.clock.runFor(300);
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
	await page.clock.runFor(3000);
	await tapBest();
	await expect(label(page)).toHaveText(/^Done/);
	await page.clock.runFor(500);
	await expect(page.locator('dialog[open]')).toHaveCount(0);

	await tapBest();
	await expect(page.locator('dialog[open]')).toHaveCount(1);
});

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
	await page.clock.runFor(AFTER_STOP);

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
	await page.clock.runFor(AFTER_STOP);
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

	await expect(page.getByTestId('trend')).toBeVisible();
	await expect(page.getByRole('link', { name: 'View stats' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Solve 5: 14.00' }).click();
	const details = page.getByRole('dialog', { name: 'Solve 5' });
	await expect(details.getByTestId('solve-time')).toHaveText('14.00');
	await expect(details.getByTitle('Show scramble larger')).toBeVisible();
	await details.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(details).toBeHidden();
	for (const name of ['Edit solve 5', 'Delete solve 5']) {
		await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
	}
});

test('the trend chart on the timer page links to the stats', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await open(page, { inspection: false });
	const link = page.getByRole('link', { name: 'View stats' });
	await keyboardSolve(page, 2000);
	await expect(page.getByText('Your trend shows up after two solves.')).toBeVisible();
	await expect(link).toHaveCount(0);
	await keyboardSolve(page, 3000);
	await expect(page.getByTestId('trend')).toBeVisible();
	await page.clock.resume();
	await link.click();
	await expect(page).toHaveURL(/\/stats$/);
	await expect(page.getByTestId('solve-list').locator('tbody tr')).toHaveCount(2);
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
	await page.clock.runFor(AFTER_STOP);
	await page.keyboard.press('Alt+z');
	await page.getByRole('button', { name: 'Delete solve', exact: true }).click();
	await page.getByRole('button', { name: 'Undo' }).click();
	await showSolves(page);
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(2);
});

test('the menu of the scramble: new, previous and copy', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await open(page, { inspection: false });
	const scramble = page.getByTestId('scramble');
	const text = async () => {
		await expect(scramble).toBeVisible({ timeout: 30_000 });
		return (await scramble.innerText()).trim().split(/\s+/).join(' ');
	};
	const y = async () => (await time(page).boundingBox())!.y;
	const first = await text();
	const home = await y();

	const menu = await openScrambleMenu(page);
	const previous = menu.getByRole('button', { name: 'Previous scramble' });
	await expect(previous).toBeDisabled();
	await expect(menu.locator('kbd')).toBeVisible({ visible: !isPhone(page) });
	await menu.getByRole('button', { name: 'New scramble' }).click();
	await expect(menu).toBeHidden();
	await expect.poll(text).not.toBe(first);
	expect(Math.abs((await y()) - home)).toBeLessThanOrEqual(1);

	await openScrambleMenu(page);
	await previous.click();
	await expect.poll(text).toBe(first);
	await openScrambleMenu(page);
	await expect(previous).toBeDisabled();
	await menu.getByRole('button', { name: 'Copy scramble' }).click();
	await expect(page.getByText('Scramble copied')).toBeVisible();
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied.trim().split(/\s+/).join(' ')).toBe(first);

	// A solve ends the way back.
	await openScrambleMenu(page);
	await menu.getByRole('button', { name: 'New scramble' }).click();
	await expect.poll(text).not.toBe(first);
	await keyboardSolve(page, 2000);
	await text();
	await openScrambleMenu(page);
	await expect(previous).toBeDisabled();
	// A second press on the scramble closes the menu.
	await scramble.click();
	await expect(menu).toBeHidden();
});

test('the timer does not start under the open menu of the scramble', async ({ page }) => {
	await open(page, { inspection: false });
	const pad = page.locator('[data-phase]');
	const menu = await openScrambleMenu(page);
	await page.keyboard.down('Space');
	await page.clock.runFor(400);
	await page.keyboard.up('Space');
	await expect(pad).toHaveAttribute('data-phase', 'idle');
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();

	await openScrambleMenu(page);
	const box = (await pad.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8);
	await page.mouse.down();
	await expect(menu).toBeHidden();
	await page.clock.runFor(400);
	await page.mouse.up();
	await expect(pad).toHaveAttribute('data-phase', 'idle');
	await keyboardSolve(page, 2000);
	await expect(time(page)).toHaveText('2.00');
});

for (const [width, height] of [
	[320, 568],
	[667, 300]
]) {
	test(`the menu of a long scramble is all on a ${width}x${height} screen`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await open(page);
		await page.getByLabel('Event').selectOption('minx');
		await expect(page.getByTestId('scramble')).toHaveAttribute('data-length', 'long', {
			timeout: 30_000
		});
		const menu = await openScrambleMenu(page);
		await expect(menu).toBeInViewport({ ratio: 1 });
		// Nothing lies over it.
		for (const name of ['New scramble', 'Copy scramble', 'Show larger']) {
			await menu.getByRole('button', { name }).click({ trial: true });
		}
		const bar = (await tabs(page).boundingBox())!;
		const box = (await menu.boundingBox())!;
		expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
		await expectNoSideways(page);
	});
}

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

// Shortest and longest text TNoodle gives for 3x3, whatever this run's random scrambles are.
const SHORTEST = Array(17).fill('R').join(' ');
const LONGEST = Array(21).fill("R'").join(' ');

async function forceScramble(page: Page, text: string) {
	await page.getByTestId('scramble').evaluate((el, t) => {
		const move = el.querySelector('span')!;
		el.replaceChildren(
			...t.split(' ').flatMap((m) => {
				const span = move.cloneNode() as HTMLElement;
				span.textContent = m;
				return [span, document.createTextNode(' ')];
			})
		);
		// As ScrambleBox does, which sizes the text by it.
		const longest = Math.max(...t.split(' ').map((m) => m.length));
		(el as HTMLElement).style.setProperty(
			'--two-lines',
			String(Math.ceil((t.length + longest - 1) / 2))
		);
	}, text);
}

test('the digits stay put whatever the length of the 3x3 scramble', async ({ page }) => {
	await open(page);
	const y = async () => (await time(page).boundingBox())!.y;
	const home = await y();
	for (const text of [SHORTEST, LONGEST]) {
		await forceScramble(page, text);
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

test('desktop: Solves hides and shows the panel, and a reload keeps the choice', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await open(page, { inspection: false });
	const nav = page.getByRole('navigation', { name: 'Sidebar' });
	const solves = nav.getByRole('button', { name: 'Solves' });
	const timer = page.getByRole('region', { name: 'Timer', exact: true });
	await expect(panel(page)).toBeVisible();
	await expect(solves).toHaveAttribute('aria-pressed', 'true');
	const before = (await timer.boundingBox())!.width;

	await solves.click();
	await expect(panel(page)).toBeHidden();
	await expect(solves).toHaveAttribute('aria-pressed', 'false');
	await expect(nav.getByRole('link', { name: 'Timer' })).toHaveAttribute('aria-current', 'page');
	expect((await timer.boundingBox())!.width).toBeGreaterThan(before + 300);
	// The other settings are still there, and Space goes to the timer instead of the clicked button.
	expect(
		JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SETTINGS)) ?? '{}')
	).toMatchObject({ panel: false, inspection: false, sound: false, preview: false });
	await keyboardSolve(page, 2000);
	await expect(panel(page)).toBeHidden();

	await page.clock.resume();
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(panel(page)).toBeHidden();
	await solves.click();
	await expect(panel(page)).toBeVisible();
	await page.reload();
	await expect(panel(page)).toBeVisible({ timeout: 30_000 });
});

test('phone: Solves takes the place of the timer, which stays quiet', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await open(page, { inspection: false });
	const solves = tabs(page).getByRole('button', { name: 'Solves' });
	const timerTab = tabs(page).getByRole('link', { name: 'Timer' });
	await keyboardSolve(page, 2000);
	await expect(panel(page)).toBeHidden();

	await solves.click();
	await expect(panel(page)).toBeVisible();
	await expect(time(page)).toBeHidden();
	await expect(solves).toHaveAttribute('aria-pressed', 'true');
	await expect(timerTab).not.toHaveAttribute('aria-current');
	await page.keyboard.down('Space');
	await page.clock.runFor(400);
	await page.keyboard.up('Space');
	await page.clock.runFor(400);
	await page.keyboard.press('Alt+3');
	await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'stopped');
	await expect(page.getByTestId('recent-solves').locator('li')).toHaveCount(1);
	await expect(page.getByTestId('recent-solves')).toContainText('2.00');

	await solves.click();
	await expect(panel(page)).toBeHidden();
	await expect(time(page)).toHaveText('2.00');
	await expect(timerTab).toHaveAttribute('aria-current', 'page');

	await solves.click();
	await showTimer(page);
	await keyboardSolve(page, 3000);
	await expect(time(page)).toHaveText('3.00');

	// Not remembered.
	await solves.click();
	await expect(panel(page)).toBeVisible();
	await page.clock.resume();
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(panel(page)).toBeHidden();
});

test('Solves on another page opens the timer page with the panel shown', async ({ page }) => {
	// Hidden on desktop before: opening it from elsewhere shows it, and keeps the other settings.
	await page.addInitScript(
		([key, value]) => {
			if (!localStorage.getItem(key)) localStorage.setItem(key, value);
		},
		[SETTINGS, JSON.stringify({ panel: false, inspection: false, holdMs: 550 })]
	);
	await page.goto('/stats');
	const solves = page.getByRole('navigation').getByRole('button', { name: 'Solves' });
	await expect(solves).toHaveAttribute('aria-pressed', 'false');
	await solves.click();
	await expect(page).toHaveURL(/\/$/);
	await expect(panel(page)).toBeVisible();
	await expect(solves).toHaveAttribute('aria-pressed', 'true');
	expect(
		JSON.parse((await page.evaluate((k) => localStorage.getItem(k), SETTINGS)) ?? '{}')
	).toMatchObject({ panel: !isPhone(page), inspection: false, holdMs: 550 });

	// Leaving resets it on phones; desktop keeps it.
	await page.getByRole('navigation').getByRole('link', { name: 'Stats', exact: true }).click();
	await expect(page).toHaveURL(/\/stats$/);
	await page.getByRole('navigation').getByRole('link', { name: 'Timer', exact: true }).click();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(panel(page)).toBeVisible({ visible: !isPhone(page) });
});

test('the scramble in the details of a solve opens larger and closes back to them', async ({
	page
}) => {
	await open(page, { inspection: false });
	const scramble = (await page.getByTestId('scramble').innerText()).trim();
	await keyboardSolve(page, 2000);
	await showSolves(page);
	await page.getByRole('button', { name: /^Solve 1: 2.00/ }).click();
	const details = page.getByRole('dialog', { name: 'Solve 1', exact: true });
	await details.getByTitle('Show scramble larger').click();
	const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
	await expect(large).toBeVisible();
	const moves = (s: string) => s.trim().split(/\s+/).join(' ');
	expect(moves(await large.locator('p').innerText())).toBe(moves(scramble));
	await large.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(large).toBeHidden();
	await expect(details).toBeVisible();
	await details.getByTitle('Show scramble larger').click();
	await page.keyboard.press('Escape');
	await expect(large).toBeHidden();
	await expect(details).toBeVisible();
});

test('phones: back during the inspection cancels it and stays on the timer', async ({
	page
}, info) => {
	test.skip(info.project.name === 'desktop-chromium', 'back is guarded on touch screens');
	await page.goto('/stats');
	await open(page);
	const pad = page.locator('button', { has: page.getByTestId('time') });
	const tap = async () => {
		await pad.tap();
		await expect(label(page)).toHaveText(/^Inspecting/);
	};
	for (let i = 0; i < 2; i++) {
		await tap();
		await page.evaluate(() => history.back());
		await expect(label(page)).toHaveText(/^Tap to inspect/);
		expect(new URL(page.url()).pathname).toBe('/');
	}
	// An inspection that ends by itself leaves no extra entry behind.
	await tap();
	await page.clock.runFor(17_050);
	await expect(time(page)).toHaveText('DNF');
	await page.waitForTimeout(300);
	await page.evaluate(() => history.back());
	await expect
		.poll(async () => {
			await page.clock.runFor(50).catch(() => {});
			return new URL(page.url()).pathname;
		})
		.toBe('/stats');
});

/** The middle of the timer, and beside it for another hand. */
async function places(page: Page) {
	const box = (await page.locator('[data-phase]').boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	return [
		{ x, y },
		{ x: x + 80, y }
	];
}

test('phones: back during a solve stops it and stays on the timer', async ({ page }, info) => {
	test.skip(info.project.name === 'desktop-chromium', 'back is guarded on touch screens');
	await page.goto('/stats');
	await open(page, { inspection: false });
	const touch = await hands(page);
	const [middle] = await places(page);
	const start = async () => {
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await touch(middle);
		await page.clock.runFor(300);
		await expect(label(page)).toHaveText('Release to start');
		await touch();
		await expect(label(page)).toHaveText('Solving');
		await page.clock.runFor(2000);
	};
	await start();
	await page.evaluate(() => history.back());
	await expect(label(page)).toHaveText(/^Done/);
	await expect(time(page)).toHaveText('2.00');
	expect(new URL(page.url()).pathname).toBe('/');
	await page.clock.runFor(AFTER_STOP);

	// A solve that ends as usual leaves no extra entry behind.
	await start();
	await touch(middle);
	await touch();
	await expect(label(page)).toHaveText(/^Done/);
	await page.waitForTimeout(300);
	await page.evaluate(() => history.back());
	await expect
		.poll(async () => {
			await page.clock.runFor(50).catch(() => {});
			return new URL(page.url()).pathname;
		})
		.toBe('/stats');
	// Both solves are there.
	await expect(page.getByTestId('solve-list').locator('tbody tr')).toHaveCount(2);
});

for (const inspection of [true, false]) {
	test(`phones: a stop with two hands is one stop (inspection ${inspection ? 'on' : 'off'})`, async ({
		page
	}, info) => {
		test.skip(info.project.name === 'desktop-chromium', 'touch screens only');
		await open(page, { inspection });
		const touch = await hands(page);
		const [left, right] = await places(page);
		if (inspection) {
			await touch(left);
			await touch();
			await expect(label(page)).toHaveText(/^Inspecting/);
		}
		await touch(left);
		await page.clock.runFor(300);
		await expect(label(page)).toHaveText('Release to start');
		await touch();
		await page.clock.runFor(2000);

		await touch(left);
		await page.clock.runFor(30);
		await touch(left, right);
		await page.clock.runFor(400);
		await touch(left);
		await touch();
		await expect(label(page)).toHaveText(/^Done/);
		await expect(time(page)).toHaveText('2.00');
		// No inspection that runs out unseen.
		await page.clock.runFor(18_000);
		await expect(time(page)).toHaveText('2.00');

		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await touch(left);
		await expect(label(page)).toHaveText(inspection ? /^Inspecting/ : 'Hold…');
		await touch();
	});
}

test('a DNF without a time stays one', async ({ page }) => {
	await open(page);
	await page.keyboard.press('Space');
	await page.clock.runFor(17_050);
	await expect(time(page)).toHaveText('DNF');
	const last = page.getByRole('group', { name: 'Last solve' });
	for (const name of ['+2', 'DNF']) {
		await expect(last.getByRole('button', { name, exact: true })).toBeDisabled();
	}
	await page.clock.runFor(AFTER_STOP);
	await page.keyboard.press('Alt+1');
	await page.clock.runFor(100);
	await expect(time(page)).toHaveText('DNF');
});

test('another tab shows a new solve without a reload', async ({ page, context }) => {
	await open(page, { inspection: false });
	const other = await context.newPage();
	await other.goto('/stats');
	await expect(other.getByRole('heading', { name: /in this session yet$/ })).toBeVisible();
	await keyboardSolve(page, 2000);
	await expect(other.getByTestId('solve-list').locator('tbody tr')).toHaveCount(1);
});

test('a hold taken over by a system gesture does not start the solve', async ({ page }) => {
	await open(page, { inspection: false });
	const pad = page.locator('button', { has: page.getByTestId('time') });
	const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true, bubbles: true };
	await pad.dispatchEvent('pointerdown', touch);
	await page.clock.runFor(400);
	await expect(label(page)).toHaveText('Release to start');
	await pad.dispatchEvent('pointercancel', touch);
	await expect(label(page)).not.toHaveText('Solving');
	await expect(time(page)).toHaveText('0.00');
});

for (const height of [540, 600, 800]) {
	test(`phone ${height}px high: one drawing at the bottom opens large`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height });
		await open(page, { preview: true });
		const small = page.getByTitle('Show drawing larger');
		await expect(small).toHaveCount(1);
		await expect(small).toBeInViewport({ ratio: 1 });
		expect((await small.boundingBox())!.y).toBeGreaterThan((await time(page).boundingBox())!.y);
		await small.click();
		const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
		await expect(large.getByTestId('scramble-image')).toBeVisible();
		await large.getByRole('button', { name: 'Close', exact: true }).click();
		await expect(large).toBeHidden();
	});
}

/** 100 solves of 10 minutes and more, for a value in every stat. */
async function importLongTimes(page: Page) {
	const file = JSON.stringify({
		session1: Array.from({ length: 100 }, (_, i) => [
			[0, 6_000_000 + i * 10],
			"R U R' U'",
			'',
			1_700_000_000 + i * 6000
		]),
		properties: { sessionData: JSON.stringify({ 1: { name: 'Main', opt: {} } }) }
	});
	await page.getByRole('button', { name: 'Timer settings' }).click();
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Import solves' });
	await dialog.getByLabel('Export file').setInputFiles({
		name: 'cstimer.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from(file)
	});
	await dialog.getByRole('button', { name: 'Import 100 solves' }).click();
	await expect(dialog).toBeHidden();
}

for (const [width, height, layout] of [
	[390, 780, 'column'],
	[360, 640, 'column'],
	[320, 568, 'square'],
	[320, 780, 'row'],
	[667, 300, 'side']
] as const) {
	test(`phone ${width}x${height}: four stats (${layout}) fit with long times, and nothing moves`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height });
		await page.addInitScript(
			([key, value]) => localStorage.setItem(key, value),
			[SETTINGS, JSON.stringify({ inspection: false, sound: false, preview: layout !== 'row' })]
		);
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		const stats = page.getByTestId('quick-stats');
		const drawing = page.getByTitle('Show drawing larger');
		const at = async (l: typeof stats) => (await l.boundingBox())!;
		await expect(stats).toBeVisible();
		const home = await at(time(page));
		const room = await at(stats);
		await importLongTimes(page);

		const cells = stats.getByRole('button');
		await expect(cells).toHaveText([
			/^\s*Best\s+100:00\.00/,
			/^\s*Ao5\s+100:00\.97/,
			/^\s*Ao12\s+100:00\.9/,
			/^\s*Ao100\s+100:00\.49/
		]);
		expect((await at(time(page))).y).toBeCloseTo(home.y, 0);
		expect(await at(stats)).toEqual(room);
		await expect(stats).toBeInViewport({ ratio: 1 });
		await expectNoSideways(page);
		// The value stays in its cell, clear of the label.
		for (const cell of await cells.all()) {
			const [box, label, value] = await Promise.all([
				at(cell),
				at(cell.locator('span').nth(0)),
				at(cell.locator('span').nth(1))
			]);
			expect(value.x).toBeGreaterThanOrEqual(box.x);
			expect(value.x + value.width).toBeLessThanOrEqual(box.x + box.width);
			expect(value.y).toBeGreaterThanOrEqual(box.y - 1);
			expect(value.y + value.height).toBeLessThanOrEqual(box.y + box.height + 1);
			const beside = value.x >= label.x + label.width;
			expect(beside || value.y >= label.y + label.height - 2).toBe(true);
		}

		if (layout === 'row') {
			await expect(drawing).toHaveCount(0);
		} else {
			await expect(drawing).toBeInViewport({ ratio: 1 });
			const image = await at(drawing);
			if (layout === 'side') expect(image.y).toBeGreaterThanOrEqual(room.y + room.height);
			else expect(image.x).toBeGreaterThanOrEqual(room.x + room.width);
			if (layout === 'column') {
				expect(image.height).toBeCloseTo(room.height, 0);
				expect(image.width).toBeGreaterThan(room.width);
			}
		}
		const phase = await at(label(page));
		expect(phase.y + phase.height).toBeLessThanOrEqual(
			layout === 'side' ? (await at(tabs(page))).y : room.y
		);

		await cells.nth(3).click();
		await expect(page.getByRole('dialog', { name: 'Ao100', exact: true })).toBeVisible();
	});
}

for (const [width, height] of [
	[667, 300],
	[740, 360]
]) {
	for (const scrambleSize of ['m', 'xl']) {
		test(`phone on its side (${width}x${height}), scramble size ${scrambleSize}: nothing overlaps or moves`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			await open(page, { inspection: false, preview: true, scrambleSize });
			const y = async () => (await time(page).boundingBox())!.y;
			const home = await y();
			await keyboardSolve(page, 12_340);
			const scramble = page.getByTestId('scramble');
			await expect(scramble).toBeVisible({ timeout: 30_000 });
			// Wait for the glide back.
			await expect.poll(async () => Math.abs((await y()) - home)).toBeLessThanOrEqual(1);

			const parts = {
				scramble,
				time: time(page),
				label: label(page),
				actions: page.getByRole('group', { name: 'Last solve' }),
				stats: page.getByTestId('quick-stats'),
				drawing: page.getByTitle('Show drawing larger')
			};
			for (const text of [SHORTEST, LONGEST]) {
				await forceScramble(page, text);
				const boxes = await Promise.all(
					Object.entries(parts).map(async ([name, l]) => ({ name, ...(await l.boundingBox())! }))
				);
				const overlaps = boxes.flatMap((a, i) =>
					boxes
						.slice(i + 1)
						.filter(
							(b) =>
								a.x < b.x + b.width - 1 &&
								b.x < a.x + a.width - 1 &&
								a.y < b.y + b.height - 1 &&
								b.y < a.y + a.height - 1
						)
						.map((b) => `${a.name}/${b.name}`)
				);
				expect(overlaps).toEqual([]);
				for (const part of Object.values(parts)) await expect(part).toBeInViewport({ ratio: 1 });
				// All of the scramble shows, without scrolling in its box.
				expect(
					await scramble.evaluate((el) => el.scrollHeight - el.clientHeight)
				).toBeLessThanOrEqual(1);
				expect(Math.abs((await y()) - home)).toBeLessThanOrEqual(1);
			}
		});
	}
}

test('phone header: settings, event, session, then theme', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await open(page);
	const header = page.locator('header');
	const parts = [
		header.getByRole('button', { name: 'Timer settings' }),
		header.getByLabel('Event', { exact: true }),
		header.getByLabel('Session', { exact: true }),
		header.getByLabel('Theme', { exact: true })
	];
	const xs = await Promise.all(parts.map(async (p) => (await p.boundingBox())!.x));
	expect(xs).toEqual([...xs].sort((a, b) => a - b));
});
