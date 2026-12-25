import { expect, test } from '@playwright/test';
import { isPhone, openScrambleMenu } from './helpers';

/** Points of the open menu that something else covers. */
const covered = (menu: Element) => {
	const box = menu.getBoundingClientRect();
	const bad: string[] = [];
	for (let x = box.left + 6; x < box.right - 6; x += 20) {
		for (let y = box.top + 6; y < box.bottom - 6; y += 10) {
			if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
			const top = document.elementFromPoint(x, y);
			if (!top || !menu.contains(top)) bad.push(`${x | 0},${y | 0} ${top?.tagName}`);
		}
	}
	return bad;
};

/** The rows of the theme menu that are at least partly in view, and if the chosen one is wholly. */
const rowsInView = (menu: Element) => {
	const box = menu.getBoundingClientRect();
	const rows = [...menu.children].map((row) => row.getBoundingClientRect());
	const chosen = menu.querySelector('[aria-current]')!.getBoundingClientRect();
	return {
		rows: rows.filter((r) => r.bottom > box.top + 1 && r.top < box.bottom - 1).length,
		chosen: chosen.top >= box.top && chosen.bottom <= box.bottom
	};
};

test('the theme menu is short and opens at the chosen theme', async ({ page }) => {
	await page.goto('/privacy');
	// Until the page runs, a desktop shows the header of phones.
	if (!isPhone(page)) await expect(page.getByRole('navigation', { name: 'Sidebar' })).toBeVisible();
	const trigger = page.getByLabel('Theme', { exact: true });
	const themes = page.locator('details[open] ul');
	for (const next of ['Nord', 'Silk', 'System']) {
		await trigger.click();
		await expect(themes).toBeVisible();
		await expect.poll(() => themes.evaluate(rowsInView)).toEqual({ rows: 6, chosen: true });
		// Playwright's own click moves the page by a few pixels.
		expect(await page.evaluate(() => scrollY)).toBeLessThan(38);
		await themes.getByRole('button', { name: next, exact: true }).click();
		await expect(themes).toBeHidden();
	}
});

test('nothing on the timer page covers an open menu', async ({ page }, info) => {
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });

	await page.getByLabel('Theme', { exact: true }).click();
	const themes = page.locator('details[open] ul');
	await expect(themes).toBeVisible();
	if (process.env.SHOTS)
		await page.screenshot({ path: `${process.env.SHOTS}/menu-theme-${info.project.name}.png` });
	expect(await themes.evaluate(covered)).toEqual([]);
	await page.getByLabel('Theme', { exact: true }).click();
	await expect(themes).toBeHidden();

	const menu = await openScrambleMenu(page);
	if (process.env.SHOTS)
		await page.screenshot({ path: `${process.env.SHOTS}/menu-scramble-${info.project.name}.png` });
	expect(await menu.evaluate(covered)).toEqual([]);
});
