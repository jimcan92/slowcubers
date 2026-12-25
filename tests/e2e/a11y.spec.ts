import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openScrambleMenu, showSolves } from './helpers.ts';

const PAGES = [
	'/',
	'/stats',
	'/algs',
	'/practice',
	'/more',
	'/cube',
	'/two-hand',
	'/login',
	'/store',
	'/privacy'
];
const THEMES = ['slowcubers-light', 'slowcubers-dark'];

async function expectNoSeriousViolations(page: Page) {
	const results = await new AxeBuilder({ page }).analyze();
	const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
	expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
		[]
	);
}

async function useTheme(page: Page, theme: string, settings?: object) {
	await page.addInitScript(
		([t, s]) => {
			localStorage.setItem('slowcubers:theme', t);
			if (s) localStorage.setItem('slowcubers:timer-settings', s);
		},
		[theme, settings ? JSON.stringify(settings) : ''] as const
	);
}

for (const theme of THEMES) {
	for (const path of PAGES) {
		test(`${path} has no serious a11y violations in ${theme}`, async ({ page }) => {
			await useTheme(page, theme);
			await page.goto(path);
			await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
			await expect(page.locator('main')).toBeVisible();
			await expectNoSeriousViolations(page);
		});
	}

	test(`cases and practice have no serious a11y violations in ${theme}`, async ({ page }) => {
		await useTheme(page, theme, { sound: false });
		for (const [set, name] of [
			['pll', 'T perm'],
			['f2l', 'F2L 1'],
			['oll2', 'Line']
		]) {
			await page.goto(`/algs?set=${set}`);
			await expect(page.locator('main').getByRole('listitem').first()).toBeVisible();
			await expectNoSeriousViolations(page);
			await page.getByRole('button', { name: new RegExp(`^${name}(?!\\d)`) }).click();
			await expect(page.getByRole('dialog', { name, exact: true })).toBeVisible();
			await page.waitForTimeout(400);
			await expectNoSeriousViolations(page);
		}

		await page.goto('/practice?set=pll2');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await page.getByRole('button', { name: '6 of 6 cases' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.waitForTimeout(400);
		await expectNoSeriousViolations(page);
		await page.getByRole('button', { name: 'Done', exact: true }).click();
		await page.keyboard.down('Space');
		await page.waitForTimeout(400);
		await page.keyboard.up('Space');
		await page.waitForTimeout(200);
		await page.keyboard.press('KeyS');
		await expect(page.getByRole('group', { name: 'Last solve' })).toBeVisible();
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await expectNoSeriousViolations(page);
	});

	test(`rankings and records with data have no serious a11y violations in ${theme}`, async ({
		page
	}) => {
		await useTheme(page, theme);
		for (const job of ['wca-import', 'wca-records']) {
			expect((await page.request.post(`/api/test/${job}`, { data: {} })).ok()).toBe(true);
		}
		for (const path of ['official', 'official?scope=world', 'records']) {
			await page.goto(`/leaderboards/${path}`);
			await expect(page.getByTestId('wca-attribution')).toBeVisible();
			await expectNoSeriousViolations(page);
		}
		await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ body: 'video' }));
		await page.getByRole('button', { name: /^Play video/ }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.waitForTimeout(400);
		await expectNoSeriousViolations(page);
	});

	test(`the menu of the scramble has no serious a11y violations in ${theme}`, async ({ page }) => {
		await useTheme(page, theme, { sound: false });
		for (const path of ['/', '/practice?set=pll2']) {
			await page.goto(path);
			await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
			await openScrambleMenu(page);
			await page.waitForTimeout(400);
			await expectNoSeriousViolations(page);
		}
	});

	test(`timer while inspecting has no serious a11y violations in ${theme}`, async ({ page }) => {
		await useTheme(page, theme, { inspection: true, sound: false, preview: false });
		await page.clock.install();
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await page.keyboard.down('Space');
		await page.keyboard.up('Space');
		await expect(page.getByTestId('phase-label')).toHaveText(/^Inspecting/);
		await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
		await page.clock.runFor(8050);
		await expect(page.getByTestId('warning')).toBeVisible();
		// axe schedules its own timers: let time flow again (inspection still has ~8 s left).
		await page.clock.resume();
		await expectNoSeriousViolations(page);
	});

	test(`timer after a solve and stats with data have no serious a11y violations in ${theme}`, async ({
		page
	}) => {
		await useTheme(page, theme, { inspection: false, sound: false, preview: false });
		await page.goto('/');
		await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
		await page.keyboard.down('Space');
		await page.waitForTimeout(400);
		await page.keyboard.up('Space');
		await page.waitForTimeout(200);
		await page.keyboard.press('KeyS');
		await expect(page.getByTestId('phase-label')).toHaveText(/^Done/);
		await expectNoSeriousViolations(page);

		await page.getByRole('button', { name: 'Timer settings' }).click();
		await expect(page.getByRole('dialog', { name: 'Timer settings' })).toBeVisible();
		await page.waitForTimeout(400);
		await expectNoSeriousViolations(page);

		await page.goto('/');
		await showSolves(page);
		await expect(page.getByTestId('recent-solves')).toBeVisible();
		await expectNoSeriousViolations(page);
		await page.getByRole('button', { name: /^Solve 1:/ }).click();
		await expect(page.getByRole('dialog', { name: 'Solve 1' })).toBeVisible();
		await page.waitForTimeout(400);
		await expectNoSeriousViolations(page);

		await page.goto('/stats');
		await expect(page.getByTestId('solve-list')).toBeVisible();
		await expectNoSeriousViolations(page);
	});
}
