import { expect, test, type Page } from '@playwright/test';
import { isPhone } from './helpers.ts';

/** Replaces the browser's wake lock, which headless browsers may refuse, and counts held locks. */
async function open(page: Page) {
	await page.addInitScript(() => {
		const w = window as unknown as { held: number };
		w.held = 0;
		const request = async () => {
			w.held++;
			let on = true;
			const release = async () => {
				if (on) w.held--;
				on = false;
			};
			return { release, addEventListener: () => {} };
		};
		Object.defineProperty(navigator, 'wakeLock', { value: { request } });
		if (!localStorage.getItem('slowcubers:timer-settings')) {
			localStorage.setItem(
				'slowcubers:timer-settings',
				JSON.stringify({ inspection: false, sound: false, holdMs: 0 })
			);
		}
	});
	await page.goto('/');
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
}

/** The bottom bar on phones, the sidebar on desktop. */
const nav = (page: Page) => page.getByRole('navigation', { name: /^(Tabs|Sidebar)$/ });

const held = (page: Page) =>
	expect.poll(() => page.evaluate(() => (window as unknown as { held: number }).held));

async function setKeepOn(page: Page, on: boolean) {
	await page.getByRole('button', { name: 'Timer settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Timer settings' });
	await dialog.getByRole('checkbox', { name: /Keep screen on/ }).setChecked(on);
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
}

test('by default the screen stays on only during a solve', async ({ page }) => {
	await open(page);
	await held(page).toBe(0);
	await page.keyboard.press('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await held(page).toBe(1);
	await page.keyboard.press('Space');
	await held(page).toBe(0);
});

test('"Keep screen on" works on every page, after a solve and after a reload', async ({ page }) => {
	await open(page);
	await setKeepOn(page, true);
	await held(page).toBe(1);

	await page.keyboard.press('Space');
	await expect(page.getByTestId('phase-label')).toHaveText('Solving');
	await page.keyboard.press('Space');
	await expect(page.getByTestId('phase-label')).not.toHaveText('Solving');
	await held(page).toBe(1);

	for (const name of ['Stats', isPhone(page) ? 'More' : 'Ranks']) {
		await nav(page).getByRole('link', { name }).click();
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await held(page).toBe(1);
	}
	await page.reload();
	await held(page).toBe(1);

	await nav(page).getByRole('link', { name: 'Timer' }).click();
	await expect(page.getByTestId('scramble')).toBeVisible({ timeout: 30_000 });
	await setKeepOn(page, false);
	await held(page).toBe(0);
});
