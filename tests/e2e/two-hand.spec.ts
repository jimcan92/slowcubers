import { expect, test, type Page } from '@playwright/test';
import { AFTER_STOP, drag, hands, isPhone, moreRow } from './helpers.ts';

const time = (page: Page) => page.getByTestId('time');
const label = (page: Page) => page.getByTestId('phase-label');

const SIZES = [
	{ width: 568, height: 320 },
	{ width: 320, height: 568 },
	{ width: 844, height: 390 }
];

async function settings(page: Page, { inspection = false } = {}) {
	await page.addInitScript(
		(value) => {
			if (!localStorage.getItem('slowcubers:timer-settings'))
				localStorage.setItem('slowcubers:timer-settings', value);
		},
		JSON.stringify({ inspection, sound: false })
	);
}

async function open(page: Page, options = {}) {
	await settings(page, options);
	await page.clock.install();
	await page.goto('/two-hand');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	const t = await page.evaluate(() => Date.now());
	await page.clock.pauseAt(t + 1000);
}

async function middle(page: Page, side: 'left' | 'right') {
	const box = (await page.locator(`[data-hand="${side}"]`).boundingBox())!;
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.beforeEach(({ hasTouch }) => {
	test.skip(!hasTouch, 'touch screens only');
});

for (const size of SIZES) {
	test(`two hands start and stop, again and again (${size.width}x${size.height})`, async ({
		page
	}) => {
		await page.setViewportSize(size);
		await open(page);
		const touch = await hands(page);
		const [left, right] = [await middle(page, 'left'), await middle(page, 'right')];

		await touch(left);
		await page.clock.runFor(1000);
		await expect(label(page)).toHaveText('Now the other hand');
		await touch();

		// The second one as soon as it may.
		for (let n = 0; n < 2; n++) {
			await touch(left, right);
			await expect(label(page)).toHaveText('Hold…');
			await page.clock.runFor(300);
			await expect(label(page)).toHaveText('Release to start');
			// The right hand lifts, then the left one.
			await touch(left);
			await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'running');
			await touch();
			await page.clock.runFor(1000);
			await expect(page.getByRole('link', { name: 'Close two-hand timer' })).toBeHidden();
			// The pads stay, to show where the hands stop it.
			for (const side of ['left', 'right'])
				await expect(page.locator(`[data-hand="${side}"]`)).toBeInViewport({ ratio: 1 });

			await touch(left);
			await page.clock.runFor(1000);
			await expect(page.locator('[data-phase]')).toHaveAttribute('data-phase', 'running');
			await touch(left, right);
			await expect(time(page)).toHaveText('2.00');
			await touch();
			await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
			await page.clock.runFor(AFTER_STOP);
			await expect(label(page)).toHaveText(/^Done/);
			await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
		}
	});

	test(`everything is on the screen, on its side (${size.width}x${size.height})`, async ({
		page
	}) => {
		await page.setViewportSize(size);
		await settings(page);
		await page.goto('/two-hand');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await page.locator('[data-hand="left"]').waitFor();
		const touch = await hands(page);
		const [left, right] = [await middle(page, 'left'), await middle(page, 'right')];
		await touch(left, right);
		await expect(label(page)).toHaveText('Release to start');
		await touch();
		await page.waitForTimeout(100);
		await touch(left, right);
		await touch();
		const last = page.getByRole('group', { name: 'Last solve' });
		await expect(last).toBeVisible();

		const upright = size.height > size.width;
		if (upright) expect(left.y).toBeLessThan(right.y);
		else expect(left.x).toBeLessThan(right.x);
		const parts = [
			page.locator('[data-hand="left"]'),
			page.locator('[data-hand="right"]'),
			page.getByTestId('scramble'),
			time(page),
			page.locator('dl'),
			page.getByRole('combobox', { name: 'Event' }),
			page.getByRole('link', { name: 'Close two-hand timer' }),
			...(await last.getByRole('button').all())
		];
		for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });

		// Dialogs and toasts lie on their side with it.
		const lies = async (selector: string) => {
			const box = (await page.locator(selector).boundingBox())!;
			return upright ? box.height > box.width : box.width > box.height;
		};
		await last.getByRole('button', { name: 'Delete' }).tap();
		await expect(page.getByRole('dialog', { name: 'Delete this solve?' })).toBeVisible();
		await page.waitForTimeout(400);
		expect(await lies('dialog[open] .modal-box')).toBe(true);
		await page.getByRole('button', { name: 'Delete solve', exact: true }).tap();
		await expect(page.getByRole('button', { name: 'Undo' })).toBeInViewport({ ratio: 1 });
		expect(await lies('.toast .alert')).toBe(true);
		await page.getByTestId('scramble').tap();
		await page.getByRole('button', { name: 'Show larger' }).tap();
		await expect(page.getByRole('dialog', { name: 'Scramble' })).toBeVisible();
		await page.waitForTimeout(400);
		expect(await lies('dialog[open] .modal-box')).toBe(true);
	});
}

/** 300 solves, for a list that is higher than the screen. */
const MANY = JSON.stringify({
	session1: Array.from({ length: 300 }, (_, i) => [
		[0, 10_000 + i * 10],
		'R U',
		'',
		1_700_000_000 + i * 60
	]),
	properties: { sessionData: JSON.stringify({ 1: { name: 'Many', opt: {} } }) }
});

for (const size of SIZES.slice(0, 2)) {
	test(`the session, its solves and the stats (${size.width}x${size.height})`, async ({
		page
	}, info) => {
		await page.setViewportSize(size);
		await settings(page);
		await page.goto('/two-hand');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await page.locator('[data-hand="left"]').waitFor();
		const upright = size.height > size.width;
		const touch = await hands(page);
		const [left, right] = [await middle(page, 'left'), await middle(page, 'right')];
		const phase = page.locator('[data-phase]');
		const last = page.getByRole('group', { name: 'Last solve' });
		const button = page.getByRole('button', { name: 'Session and solves' });
		const dialog = page.getByRole('dialog', { name: 'Session', exact: true });
		const rows = dialog.getByTestId('recent-solves').locator('li');
		const close = (of = dialog) => of.getByRole('button', { name: 'Close', exact: true }).tap();
		const shot = async (name: string) => {
			if (!process.env.SHOTS) return;
			await page.waitForTimeout(400);
			const file = `two-hand-${name}-${size.width}-${info.project.name}.png`;
			await page.screenshot({ path: `${process.env.SHOTS}/${file}` });
		};

		for (let n = 0; n < 2; n++) {
			await touch(left, right);
			await expect(label(page)).toHaveText('Release to start');
			await touch();
			await expect(phase).toHaveAttribute('data-phase', 'running');
			await expect(button).toBeHidden();
			await page.waitForTimeout(100);
			await touch(left, right);
			await touch();
			await expect(phase).toHaveAttribute('data-phase', 'stopped');
			await expect(last).toBeVisible();
			await page.waitForTimeout(AFTER_STOP);
		}
		await expect(button).toBeInViewport({ ratio: 1 });
		await shot('page');

		await button.tap();
		await expect(rows).toHaveCount(2);
		await expect(rows.first().getByRole('button')).toHaveAccessibleName(/^Solve 2:/);
		for (const name of ['Close', 'New session', 'Edit session'])
			await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
		await shot('session');

		// Nothing in it reaches the pads.
		await rows.first().tap();
		const details = page.getByRole('dialog', { name: 'Solve 2', exact: true });
		await expect(details.getByTestId('solve-time')).toBeVisible();
		await shot('solve');
		await close(details);
		await expect(details).toBeHidden();
		await expect(dialog).toBeVisible();
		await expect(phase).toHaveAttribute('data-phase', 'stopped');

		// A deleted solve can come back: the dialog does not stay over the Undo.
		await rows.first().tap();
		await details.getByRole('button', { name: 'Delete' }).tap();
		await page.getByRole('button', { name: 'Delete solve', exact: true }).tap();
		await expect(dialog).toBeHidden();
		await page.getByRole('button', { name: 'Undo' }).tap();
		await button.tap();
		await expect(rows).toHaveCount(2);

		await dialog.getByRole('button', { name: 'New session' }).tap();
		const naming = page.getByRole('dialog', { name: 'New session', exact: true });
		await naming.getByLabel('Session name').fill('Lying flat');
		await naming.getByRole('button', { name: 'Create' }).tap();
		const session = dialog.getByRole('combobox', { name: 'Session' });
		await expect(session.locator('option:checked')).toHaveText('Lying flat');
		await expect(dialog.getByTestId('empty')).toBeVisible();
		await shot('empty');

		await dialog.getByRole('button', { name: 'Import old solves' }).tap();
		const importing = page.getByRole('dialog', { name: 'Import solves' });
		await importing
			.getByLabel('Export file')
			.setInputFiles({ name: 'many.txt', mimeType: 'text/plain', buffer: Buffer.from(MANY) });
		await importing.getByRole('button', { name: 'Import 300 solves' }).tap();
		await expect(importing).toBeHidden();
		await expect(session.locator('option:checked')).toHaveText('Many');
		await expect(rows).toHaveCount(100);
		await shot('many');

		// The solves scroll by touch, and nothing around them does.
		const third = (await rows.nth(2).boundingBox())!;
		const from = { x: third.x + third.width / 2, y: third.y + third.height / 2 };
		await drag(page, from, upright ? { x: from.x + 90, y: from.y } : { x: from.x, y: from.y - 90 });
		const scrolled = () =>
			rows.first().evaluate((row) => row.closest('.overflow-y-auto')!.scrollTop);
		await expect.poll(scrolled).toBeGreaterThan(40);
		// It rolls on for a moment, and a tap would only stop that.
		await expect
			.poll(async () => {
				const before = await scrolled();
				await page.waitForTimeout(200);
				return (await scrolled()) - before;
			})
			.toBe(0);
		await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({
			ratio: 1
		});

		await dialog.getByRole('button', { name: /^current Ao5 / }).tap();
		const average = page.getByRole('dialog', { name: 'Ao5', exact: true });
		await expect(average.getByTestId('average-value')).toHaveText('12.97');
		await close(average);
		await close();
		await expect(dialog).toBeHidden();
		await expect(page.locator('.two-hand dl')).toContainText('12.97');
		await expect(phase).toHaveAttribute('data-phase', 'stopped');

		await button.tap();
		await dialog.getByRole('link', { name: 'View stats' }).tap();
		await expect(page).toHaveURL(/\/stats$/);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByRole('navigation', { name: 'Tabs' })).toBeVisible();
		await expect.poll(() => page.evaluate(() => !document.fullscreenElement)).toBe(true);
		await page.goBack();
		await expect(page).toHaveURL(/\/two-hand$/);
		await expect(page.locator('[data-hand]')).toHaveCount(2);
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});
}

test('inspection: a tap of one hand, then both for the solve', async ({ page }) => {
	await page.setViewportSize({ width: 844, height: 390 });
	await open(page, { inspection: true });
	const touch = await hands(page);
	const [left, right] = [await middle(page, 'left'), await middle(page, 'right')];
	await expect(label(page)).toHaveText('Tap a pad to inspect');
	await touch(right);
	await expect(label(page)).toHaveText(/^Inspecting/);
	await touch();
	// A little over: the clock of the page is only read once a frame.
	await page.clock.runFor(8100);
	await expect(page.getByTestId('warning')).toHaveText('8 seconds');
	await touch(left, right);
	await page.clock.runFor(300);
	await touch();
	await page.clock.runFor(1500);
	await touch(left, right);
	await touch();
	await expect(time(page)).toHaveText('1.50');
});

test('opens from the timer settings and from More, and closes to where it was', async ({
	page
}) => {
	test.skip(!isPhone(page), 'phones only');
	await settings(page);
	const close = page.getByRole('link', { name: 'Close two-hand timer' });

	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.getByRole('button', { name: 'Timer settings' }).tap();
	await page.getByRole('link', { name: 'Open two-hand timer' }).tap();
	await expect(page).toHaveURL(/\/two-hand$/);
	await expect(page.getByRole('navigation', { name: 'Tabs' })).toHaveCount(0);
	await close.tap();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await page.goto('/more');
	await moreRow(page, 'Two-hand timer').tap();
	await expect(page).toHaveURL(/\/two-hand$/);
	await close.tap();
	await expect(page).toHaveURL(/\/more$/);
	// Browsers take a moment to leave it.
	await expect.poll(() => page.evaluate(() => !document.fullscreenElement)).toBe(true);
});

test('works offline after one online visit', async ({ page, context }) => {
	await settings(page);
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await page.reload();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await context.setOffline(true);
	await page.goto('/two-hand');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await expect(page.locator('[data-hand]')).toHaveCount(2);
	await context.setOffline(false);
});

test('fewest moves has a way back instead of a timer', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem('slowcubers:timer-current', JSON.stringify({ eventId: '333fm' }))
	);
	await page.goto('/two-hand');
	await expect(page.getByText(/^Fewest moves has no time/)).toBeVisible({ timeout: 30_000 });
	await page.getByRole('link', { name: 'Back to the timer' }).tap();
	await expect(page).toHaveURL(/\/$/);
});
