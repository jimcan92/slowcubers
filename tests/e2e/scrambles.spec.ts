import { expect, test, type Page } from '@playwright/test';
import { showSolves } from './helpers.ts';

// tnoodle-rs (wasm, in a module worker) makes the scramble and its preview drawing.
const EVENTS = [
	{ id: '444', moves: /^(?:[URFDLB]w?[2']?\s+){30,}/ },
	{ id: 'pyram', moves: /^[ULRBulrb]/ },
	{ id: 'sq1', moves: /^\(/ },
	{ id: 'clock', moves: /^UR\d[+-]/ },
	{ id: 'minx', moves: /^R(\+\+|--)/ },
	{ id: '333bf', moves: /^[URFDLB]/ },
	{ id: '333', moves: /^[URFDLB]/ }
];

async function open(page: Page, theme = 'slowcubers-light') {
	const errors: string[] = [];
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	page.on('pageerror', (e) => errors.push(e.message));
	await page.addInitScript(
		([t, s]) => {
			localStorage.setItem('slowcubers:theme', t);
			localStorage.setItem('slowcubers:timer-settings', s);
			const seen: string[] = [];
			(window as unknown as { __csp: string[] }).__csp = seen;
			document.addEventListener('securitypolicyviolation', (e) =>
				seen.push(`${e.violatedDirective} ${e.blockedURI}`)
			);
		},
		[theme, JSON.stringify({ inspection: true, sound: false, preview: true })] as const
	);
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	return errors;
}

async function expectPreview(page: Page) {
	const img = page.getByTestId('scramble-image');
	await expect(img).toBeVisible({ timeout: 30_000 });
	await expect(img).toHaveAttribute('src', /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
	expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(
		true
	);
}

test('every event gets a tnoodle scramble and a preview drawing, with no CSP errors', async ({
	page
}) => {
	const errors = await open(page);
	await expect(page.getByTestId('scramble')).toHaveText(/^[URFDLB]/);
	await expectPreview(page);

	for (const { id, moves } of EVENTS) {
		const before = await page.getByTestId('scramble').innerText();
		await page.getByLabel('Event').selectOption(id);
		await expect(page.getByTestId('scramble')).not.toHaveText(before, { timeout: 30_000 });
		await expect(page.getByTestId('scramble')).toHaveText(moves);
		await expectPreview(page);
		await expect(page.getByTestId('scramble-image')).toHaveAttribute('alt', /after this scramble$/);
	}

	expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
	expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
	expect(errors).toEqual([]);
});

test('preview screenshots (light and dark, phone width)', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel7', 'screenshots are taken on the Pixel 7 project');
	for (const theme of ['slowcubers-light', 'slowcubers-dark']) {
		await open(page, theme);
		await expectPreview(page);
		await page.screenshot({ path: `test-results/tnoodle-333-${theme}.png`, fullPage: true });
	}
	await page.getByLabel('Event').selectOption('minx');
	await expect(page.getByTestId('scramble')).toHaveText(/^R(\+\+|--)/, { timeout: 30_000 });
	await expectPreview(page);
	await page.screenshot({ path: 'test-results/tnoodle-minx-slowcubers-dark.png', fullPage: true });
});

test('the drawing opens larger with its scramble, and Space still starts the timer after', async ({
	page
}) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			'slowcubers:timer-settings',
			JSON.stringify({ inspection: false, sound: false, preview: true })
		)
	);
	await page.setViewportSize({ width: page.viewportSize()!.width, height: 800 });
	await page.goto('/');
	const small = page.getByTitle('Show drawing larger');
	await expect(small).toBeVisible({ timeout: 30_000 });
	const before = (await small.locator('img').boundingBox())!;
	const scramble = (await page.getByTestId('scramble').innerText()).trim().split(/\s+/);
	await small.click();
	const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
	const drawing = large.getByTestId('scramble-image');
	await expect(drawing).toBeVisible();
	expect((await drawing.boundingBox())!.height).toBeGreaterThan(before.height * 1.5);
	expect((await large.locator('p').innerText()).trim().split(/\s+/)).toEqual(scramble);
	await large.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(large).toBeHidden();
	await page.keyboard.down('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Release to start');
	await page.keyboard.up('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await page.keyboard.press('KeyS');
	// The same from a solve's details.
	await page.getByRole('group', { name: 'Last solve' }).waitFor();
	await showSolves(page);
	await page.getByRole('button', { name: /^Solve 1:/ }).click();
	const details = page.getByRole('dialog', { name: 'Solve 1' });
	await details.getByTitle('Show drawing larger').click();
	await expect(drawing).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(large).toBeHidden();
	await expect(details).toBeVisible();
});

test('a Megaminx drawing is on screen in the large view', async ({ page }) => {
	await page.setViewportSize({ width: page.viewportSize()!.width, height: 800 });
	await page.goto('/');
	await page.getByLabel('Event', { exact: true }).selectOption('minx');
	await expect(page.getByTestId('scramble')).toHaveText(/^\s*R(\+\+|--)/, { timeout: 30_000 });
	await page.getByTitle('Show drawing larger').click();
	const large = page.getByRole('dialog', { name: 'Scramble', exact: true });
	await expect(large.getByTestId('scramble-image')).toBeInViewport({ ratio: 0.9 });
});
