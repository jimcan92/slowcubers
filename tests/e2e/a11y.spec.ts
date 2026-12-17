import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PAGES = ['/', '/login', '/leaderboards', '/store', '/privacy'];
const THEMES = ['slowcubers-light', 'slowcubers-dark'];

for (const theme of THEMES) {
	for (const path of PAGES) {
		test(`${path} has no serious a11y violations in ${theme}`, async ({ page }) => {
			await page.addInitScript((t) => localStorage.setItem('slowcubers:theme', t), theme);
			await page.goto(path);
			await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
			await expect(page.locator('main')).toBeVisible();

			const results = await new AxeBuilder({ page }).analyze();
			const bad = results.violations.filter(
				(v) => v.impact === 'serious' || v.impact === 'critical'
			);
			expect(
				bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
			).toEqual([]);
		});
	}
}
