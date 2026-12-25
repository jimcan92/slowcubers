import { expect, test, type Page } from '@playwright/test';
import {
	cubeState,
	drag,
	expectNoSideways,
	hands,
	isPhone,
	openScrambleMenu,
	showSolves
} from './helpers.ts';

const SETS = [
	['OLL', 57],
	['PLL', 21],
	['F2L', 41],
	['2-look OLL', 10],
	['2-look PLL', 6]
] as const;

const cases = (page: Page) => page.locator('main').getByRole('listitem');
const scramble = (page: Page) => page.getByTestId('scramble');
const label = (page: Page) => page.getByTestId('phase-label');
const stat = (page: Page, name: string) =>
	page.getByTestId('practice-stats').locator('div', { hasText: name });
const lastSolve = (page: Page) => page.getByRole('group', { name: 'Last solve' });

async function openPractice(page: Page, search = '') {
	await page.goto(`/practice${search}`);
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
}

/** One timed solve; gives the time it shows. */
async function solve(page: Page) {
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	await page.keyboard.down('Space');
	await expect(label(page)).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await expect(label(page)).toHaveText('Solving');
	await page.waitForTimeout(300);
	await page.keyboard.press('KeyS');
	await expect(lastSolve(page)).toBeVisible();
	return (await page.getByTestId('time').innerText()).trim();
}

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem('slowcubers:timer-settings', JSON.stringify({ sound: false }))
	);
});

test('every set opens with all its cases', async ({ page }) => {
	await page.goto('/algs');
	const tabs = page.getByRole('navigation', { name: 'Algorithm sets' });
	for (const [name, count] of SETS) {
		await tabs.getByRole('link', { name, exact: true }).click();
		await expect(tabs.locator('[aria-current="page"]')).toHaveText(name);
		await expect(cases(page)).toHaveCount(count);
		await expect(page.getByRole('link', { name: `Practice ${name}`, exact: true })).toBeVisible();
	}
});

test('a case is practised from its dialog, and its time is kept', async ({ page }) => {
	await page.goto('/algs?set=pll');
	await page.getByRole('button', { name: /^T perm/ }).click();
	const dialog = page.getByRole('dialog', { name: 'T perm' });
	await expect(dialog.getByRole('img', { name: 'T perm' })).toBeVisible();
	await expect(dialog.getByRole('listitem').first()).toHaveText(/^\s*R U R' U' R' F/);
	await expect(dialog.getByTestId('case-times')).toHaveCount(0);
	await dialog.getByRole('link', { name: 'Practice this case' }).click();
	await expect(page).toHaveURL(/\/practice\?case=pll-t$/);
	await expect(page.getByRole('button', { name: 'Only T perm' })).toBeVisible();

	const time = await solve(page);
	await expect(page.getByTestId('case')).toContainText('Last: T perm');
	await expect(stat(page, 'Count')).toContainText('1');
	await page.reload();
	await expect(stat(page, 'Best')).toContainText(time);

	await page.goto('/algs?set=pll');
	await page.getByRole('button', { name: /^T perm/ }).click();
	await expect(dialog.getByTestId('case-times')).toContainText(time);
});

/** The dialog of a case, with its cube ready. */
async function openCase(page: Page, set: string, name: string) {
	await page.goto(`/algs?set=${set}`);
	await page.getByRole('button', { name: new RegExp(`^${name}(?!\\d)`) }).click();
	const dialog = page.getByRole('dialog', { name, exact: true });
	await expect(dialog.getByRole('button', { name: 'Play algorithm 1' })).toBeVisible({
		timeout: 30_000
	});
	// It slides in, and places measured on the way would be wrong.
	await dialog.evaluate((el) =>
		Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
	);
	return dialog;
}

test('the cube plays an algorithm and marks its moves', async ({ page }) => {
	test.setTimeout(90_000);
	const dialog = await openCase(page, 'pll', 'T perm');
	const canvas = dialog.getByRole('img', { name: 'T perm' });
	expect(await canvas.evaluate((el) => el.tagName)).toBe('CANVAS');
	const row = dialog.getByRole('listitem').first();
	const before = await row.boundingBox();
	const { state } = await cubeState(page);
	const reset = dialog.getByRole('button', { name: 'Reset cube' });
	await expect(reset).toBeHidden();

	await dialog.getByRole('button', { name: 'Play algorithm 1' }).click();
	const marked = row.locator('[aria-current="step"]');
	await expect(marked).toHaveText('R');
	await expect(marked).toHaveText('U');
	await dialog.getByRole('button', { name: 'Pause algorithm 1' }).click();
	const paused = await marked.innerText();
	await page.waitForTimeout(1000);
	await expect(marked).toHaveText(paused);
	await dialog.getByRole('button', { name: 'Play algorithm 1' }).click();
	await expect(dialog.getByRole('button', { name: 'Play algorithm 1 again' })).toBeVisible({
		timeout: 40_000
	});
	expect((await cubeState(page)).solved).toBe(true);
	await expect(marked).toHaveCount(0);
	expect(await row.boundingBox()).toEqual(before);

	await reset.click();
	expect((await cubeState(page)).state).toBe(state);
	await expect(reset).toBeHidden();
});

for (const [name, width, height] of [
	['an upright phone', 360, 640],
	['a phone on its side', 800, 360],
	['a small phone on its side', 667, 300]
] as const) {
	test(`the cube stays in view beside the last algorithm on ${name}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		const dialog = await openCase(page, 'pll', 'T perm');
		const play = dialog.getByRole('button', { name: /^Play algorithm/ }).last();
		await play.click();
		const row = dialog.getByRole('listitem').last();
		await expect(row.locator('[aria-current="step"]')).toBeInViewport({ ratio: 1 });
		await expect(dialog.getByTestId('cube')).toBeInViewport({ ratio: 1 });
		const cube = (await dialog.getByTestId('cube').boundingBox())!;
		const list = (await row.boundingBox())!;
		const beside = cube.x + cube.width <= list.x;
		const above = cube.y + cube.height <= list.y + 0.5;
		expect(beside || above).toBe(true);
		if (width > height) expect(beside).toBe(true);
	});
}

test('a finger turns a layer on the cube, and scrolls the dialog beside it', async ({ page }) => {
	test.skip(!isPhone(page), 'touch screens only');
	await page.setViewportSize({ width: 360, height: 560 });
	const dialog = await openCase(page, 'pll', 'T perm');
	const { state } = await cubeState(page);
	const cube = (await dialog.getByTestId('cube').boundingBox())!;
	const middle = { x: cube.x + cube.width / 2, y: cube.y + cube.height / 2 };
	await drag(page, middle, { x: middle.x - 60, y: middle.y });
	await expect.poll(async () => (await cubeState(page)).state).not.toBe(state);
	await expect(page).toHaveURL(/\/algs\?set=pll$/);

	const scrolled = () => dialog.locator('.overflow-y-auto').evaluate((el) => el.scrollTop);
	expect(await scrolled()).toBe(0);
	const row = (await dialog.getByRole('listitem').first().boundingBox())!;
	const from = { x: row.x + row.width - 20, y: row.y + row.height / 2 };
	await drag(page, from, { x: from.x, y: from.y - 80 });
	await expect.poll(scrolled).toBeGreaterThan(0);
});

test('without WebGL the picture and the algorithms stay', async ({ page }) => {
	await page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
			return type.startsWith('webgl') ? null : original.call(this, type as '2d');
		} as typeof original;
	});
	await page.goto('/algs?set=pll');
	await page.getByRole('button', { name: /^T perm/ }).click();
	const dialog = page.getByRole('dialog', { name: 'T perm' });
	await expect(dialog.getByText('This browser cannot show the 3D cube.')).toBeVisible();
	await expect(dialog.locator('svg[role="img"]')).toBeVisible();
	await expect(dialog.getByRole('button', { name: /algorithm/ })).toHaveCount(0);

	await page.goto('/cube');
	await expect(page.getByText(/cannot show the 3D cube/)).toBeVisible();
	await expect(page.locator('main').getByRole('button')).toHaveCount(0);
});

test('the case is hidden until it is asked for', async ({ page }) => {
	await openPractice(page, '?set=pll');
	const panel = page.getByTestId('case');
	await expect(panel).toHaveText('Scramble with your last-layer colour on top.');
	await page.getByRole('button', { name: 'Show case' }).click();
	const name = (await panel.locator('.truncate').innerText()).trim();
	expect(name).toMatch(/ perm$/);
	const menu = await openScrambleMenu(page);
	await expect(menu.getByRole('button', { name: 'Previous scramble' })).toHaveCount(0);
	await menu.getByRole('button', { name: 'Show larger' }).click();
	const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
	await expect(large).toBeVisible();
	await expect(large.locator('svg, img').filter({ visible: true })).toHaveCount(1); // the close icon
	await large.getByRole('button', { name: 'Close', exact: true }).click();

	await solve(page);
	await expect(panel).toContainText(`Last: ${name}`);
	await expect(page.getByRole('button', { name: 'Show case' })).toBeVisible();
});

test('the last solve can be changed, deleted and brought back', async ({ page }) => {
	await openPractice(page, '?case=oll-27');
	await solve(page);
	await lastSolve(page).getByRole('button', { name: '+2' }).click();
	await expect(page.getByTestId('time')).toHaveText(/\+$/);
	await lastSolve(page).getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('button', { name: 'Delete solve', exact: true }).click();
	await expect(stat(page, 'Count')).toContainText('0');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(stat(page, 'Count')).toContainText('1');
	await page.reload();
	await expect(stat(page, 'Count')).toContainText('1');
});

test('phones: back during a practice solve stops it and stays on the page', async ({
	page
}, info) => {
	test.skip(info.project.name === 'desktop-chromium', 'back is guarded on touch screens');
	await page.goto('/algs');
	await openPractice(page, '?case=pll-t');
	const box = (await page.locator('[data-phase]').boundingBox())!;
	const touch = await hands(page);
	await touch({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
	await expect(label(page)).toHaveText('Release to start');
	await touch();
	await expect(label(page)).toHaveText('Solving');
	await page.waitForTimeout(300);
	await page.evaluate(() => history.back());
	await expect(label(page)).toHaveText(/^Done/);
	await expect(page).toHaveURL(/\/practice\?case=pll-t$/);
	await expect(stat(page, 'Count')).toContainText('1');
	await page.evaluate(() => history.back());
	await expect(page).toHaveURL(/\/algs$/);
});

test('the picked cases and the last set are kept', async ({ page }) => {
	await openPractice(page);
	await page.getByRole('combobox', { name: 'Set' }).selectOption('PLL');
	await expect(page).toHaveURL(/\/practice\?set=pll$/);
	await page.getByRole('button', { name: '21 of 21 cases' }).click();
	const dialog = page.getByRole('dialog', { name: 'PLL cases to practice' });
	await dialog.getByRole('button', { name: 'None' }).click();
	await expect(dialog.getByRole('button', { name: 'Done' })).toBeDisabled();
	await dialog.getByRole('checkbox', { name: 'Edges only' }).check();
	await dialog.getByRole('button', { name: 'Done' }).click();
	const picked = page.getByRole('button', { name: '4 of 21 cases' });
	await expect(picked).toBeVisible();

	await openPractice(page);
	await expect(page.getByRole('combobox', { name: 'Set' })).toHaveValue('pll');
	await expect(picked).toBeVisible();
	await openPractice(page, '?case=oll-1');
	await openPractice(page);
	await expect(picked).toBeVisible();
});

test('practice leaves the solves of the timer and the stats alone', async ({ page }) => {
	await openPractice(page, '?case=pll-t');
	await solve(page);
	await page.goto('/');
	await showSolves(page);
	await expect(page.getByTestId('empty')).toBeVisible();
	await page.goto('/stats');
	await expect(page.getByRole('link', { name: 'Go to the timer' })).toBeVisible();
	await expect(page.getByTestId('solve-list')).toHaveCount(0);
});

test('nothing scrolls sideways at 320px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	for (const set of ['oll', 'pll', 'f2l', 'oll2', 'pll2']) {
		await page.goto(`/algs?set=${set}`);
		await expect(cases(page).first()).toBeVisible();
		await expectNoSideways(page);
	}
	const dialog = await openCase(page, 'pll', 'T perm');
	await dialog.getByRole('button', { name: 'Play algorithm 1' }).click();
	expect(
		await dialog.locator('.overflow-y-auto').evaluate((el) => el.scrollWidth - el.clientWidth)
	).toBe(0);
	await openPractice(page, '?case=pll2-adjacent');
	await expectNoSideways(page);
	await solve(page);
	await expectNoSideways(page);
});

for (const [name, width, height] of [
	['upright phone', 360, 640],
	['phone on its side', 800, 360],
	['desktop', 1280, 720]
] as const) {
	test(`practice fits a ${name} and stays put during a solve`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await openPractice(page, '?set=oll');
		const pad = page.locator('[data-phase]');
		const before = await pad.boundingBox();
		const overflow = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
		expect(await overflow()).toBeLessThanOrEqual(0);
		await expect(page.getByTestId('practice-stats')).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('button', { name: 'Show case' })).toBeInViewport({ ratio: 1 });

		await page.keyboard.down('Space');
		await expect(label(page)).toHaveText('Release to start');
		await page.keyboard.up('Space');
		await expect(label(page)).toHaveText('Solving');
		expect(await pad.boundingBox()).toEqual(before);
		await expect(page.getByRole('combobox', { name: 'Set' })).toBeHidden();
		await page.keyboard.press('KeyS');
		await expect(lastSolve(page)).toBeInViewport({ ratio: 1 });
		await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
		expect(await pad.boundingBox()).toEqual(before);
		expect(await overflow()).toBeLessThanOrEqual(0);
	});
}

test('offline: cases and practice work after one online visit', async ({ page, context }) => {
	await page.goto('/');
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await context.setOffline(true);
	await page.goto('/algs?set=pll');
	await expect(cases(page)).toHaveCount(21, { timeout: 30_000 });
	const dialog = await openCase(page, 'pll', 'T perm');
	await dialog.getByRole('button', { name: 'Play algorithm 1' }).click();
	await expect(dialog.locator('[aria-current="step"]')).toHaveCount(1);
	await dialog.getByRole('button', { name: 'Close', exact: true }).click();
	await page.getByRole('link', { name: 'Practice PLL' }).click();
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	await openPractice(page, '?case=f2l-1');
	await solve(page);
	await page.reload();
	await expect(stat(page, 'Count')).toContainText('1');
});

test('no row covers another on a low phone with the largest sizes', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ sound: false, timerSize: 'xl', scrambleSize: 'xl' })
		)
	);
	await page.setViewportSize({ width: 360, height: 560 });
	await openPractice(page, '?set=oll');
	await solve(page);
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	const rows = [
		page.getByRole('combobox', { name: 'Set' }),
		scramble(page),
		page.getByTestId('time'),
		page.getByTestId('case'),
		lastSolve(page),
		page.getByTestId('practice-stats'),
		page.getByRole('navigation', { name: 'Tabs' })
	];
	for (const height of [560, 568]) {
		await page.setViewportSize({ width: height === 560 ? 360 : 320, height });
		// The digits glide back after a solve.
		await page.waitForTimeout(500);
		let bottom = 0;
		for (const [i, row] of rows.entries()) {
			const box = (await row.boundingBox())!;
			expect(box.y, `row ${i} at ${height}px`).toBeGreaterThanOrEqual(bottom - 0.5);
			bottom = box.y + box.height;
		}
		const labelBox = (await label(page).boundingBox())!;
		const caseBox = (await page.getByTestId('case').boundingBox())!;
		expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(caseBox.y + 0.5);
		// Up to their edges, taps reach the scramble and the case, not the timer.
		for (const row of [scramble(page), page.getByTestId('case').getByRole('button')]) {
			const reached = await row.evaluate((el) => {
				const r = el.getBoundingClientRect();
				return [r.top + 2, r.bottom - 2].map((y) =>
					el.contains(document.elementFromPoint(r.left + r.width / 2, y))
				);
			});
			expect(reached).toEqual([true, true]);
		}
		// The whole scramble can be read.
		expect(await scramble(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThan(
			2
		);
	}
});

test('Back from a set goes to the page before when the address had none', async ({ page }) => {
	await page.goto('/algs');
	await page.goto('/practice');
	await expect(scramble(page)).toBeVisible({ timeout: 30_000 });
	await page.getByRole('combobox', { name: 'Set' }).selectOption('PLL');
	await expect(page).toHaveURL(/\?set=pll$/);
	await page.getByRole('combobox', { name: 'Set' }).selectOption('F2L');
	await expect(page).toHaveURL(/\?set=f2l$/);
	await page.goBack();
	await expect(page.getByRole('combobox', { name: 'Set' })).toHaveValue('pll');
	await page.goBack();
	await expect(page).toHaveURL(/\/algs$/);
});

test('times made logged out go to the member at login, whatever page opens', async ({ page }) => {
	await openPractice(page, '?case=pll-t');
	await solve(page);
	const login = async (name: string) => {
		const handle = `${name}_${Math.random().toString(36).slice(2, 8)}`;
		const res = await page.request.post('/api/test/login', {
			data: { email: `${handle}@test.invalid`, name, handle }
		});
		expect(res.ok()).toBe(true);
	};
	await login('ana');
	await page.goto('/privacy');
	const waiting = () =>
		page.evaluate(
			() =>
				new Promise<number>((resolve, reject) => {
					const open = indexedDB.open('slowcubers-practice');
					open.onerror = () => reject(open.error);
					open.onsuccess = () => {
						const count = open.result.transaction('solves').objectStore('solves').count();
						count.onsuccess = () => {
							open.result.close();
							resolve(count.result);
						};
					};
				})
		);
	await expect.poll(waiting).toBe(0);
	await login('ben');
	await openPractice(page, '?case=pll-t');
	await expect(stat(page, 'Count')).toContainText('0');
});
