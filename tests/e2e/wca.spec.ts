import { expect, test, type Page } from '@playwright/test';

// Needs the mock WCA server from playwright.config.ts (tests/mocks/wca-mock.ts on :4319).
const MOCK = 'http://127.0.0.1:4319';

const rand = () => Math.random().toString(36).slice(2, 8);
const letters = () =>
	Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join(
		''
	);
/** A random, valid WCA ID so runs and device projects never collide. */
const randomWcaId = () =>
	`${2000 + Math.floor(Math.random() * 26)}${letters()}${String(Math.floor(Math.random() * 90) + 10)}`;

async function member(page: Page, prefix = 'wca') {
	const handle = `${prefix}_${rand()}`;
	const res = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: handle, handle }
	});
	expect(res.ok()).toBe(true);
	return handle;
}

/** Chooses what the mock WCA login returns next (cookie on the mock's host). */
async function wcaAs(page: Page, query: string) {
	const res = await page.request.get(`${MOCK}/mock/as?${query}`);
	expect(res.ok()).toBe(true);
}

async function claim(page: Page) {
	await page.goto('/me/wca');
	// Wait for the page the callback redirected to: /me/wca itself would match too early.
	const back = page.waitForResponse(
		(r) => !!r.request().redirectedFrom()?.url().includes('/me/wca/callback')
	);
	await page.getByRole('link', { name: 'Claim my WCA ID' }).click();
	await back;
	await page.waitForLoadState();
}

test('claim happy path shows the ID and the badge on the profile', async ({ page }) => {
	const handle = await member(page);
	const wcaId = randomWcaId();
	await wcaAs(page, `wca_id=${wcaId}`);
	await page.goto('/me/wca');
	await expect(page.getByText('We only take your WCA ID, name and country.')).toBeVisible();
	await claim(page);
	await expect(page).toHaveURL(/result=claimed/);
	await expect(page.getByTestId('wca-claimed')).toHaveText(`Claimed ${wcaId} ✓`);
	await expect(page.getByTestId('wca-pending')).toBeVisible();

	await page.goto('/me/settings');
	await expect(page.getByTestId('wca-card')).toContainText(wcaId);
	await expect(page.getByRole('link', { name: 'Manage WCA ID' })).toHaveAttribute(
		'href',
		'/me/wca'
	);

	await page.goto(`/u/${handle}`);
	await expect(page.getByTestId('wca-badge')).toBeVisible();
	await expect(page.getByTestId('wca-id')).toHaveText(wcaId);
});

test('a WCA ID held by another account offers a dispute', async ({ page }) => {
	const wcaId = randomWcaId();
	await member(page, 'holder');
	await wcaAs(page, `wca_id=${wcaId}`);
	await claim(page);
	await expect(page).toHaveURL(/result=claimed/);

	await page.context().clearCookies();
	await member(page, 'claimant');
	await wcaAs(page, `wca_id=${wcaId}`);
	await claim(page);
	await expect(page.getByTestId('wca-result')).toContainText('already claimed by another account');
	const form = page.getByTestId('wca-dispute');
	await expect(form).toBeVisible();
	await form.getByLabel('Note for the moderators').fill('I logged in to WCA as this person.');
	await form.getByRole('button', { name: 'File dispute' }).click();
	await expect(page.getByText('Dispute sent.')).toBeVisible();
});

test('a WCA account without a WCA ID gets the explanation', async ({ page }) => {
	await member(page);
	await wcaAs(page, 'wca_id=none');
	await claim(page);
	await expect(page.getByTestId('wca-result')).toContainText("doesn't have a WCA ID yet");
	await expect(page.getByRole('link', { name: 'Claim my WCA ID' })).toBeVisible();
});

test('cancelling on WCA returns to /me/wca without an error', async ({ page }) => {
	await member(page);
	await wcaAs(page, 'deny=1');
	await claim(page);
	await expect(page).toHaveURL(/\/me\/wca$/);
	await expect(page.getByTestId('wca-result')).toHaveCount(0);
});

test('WCA being down shows "try again later"', async ({ page }) => {
	await member(page);
	await wcaAs(page, `wca_id=${randomWcaId()}&fail=1`);
	await claim(page);
	await expect(page.getByTestId('wca-result')).toContainText("can't reach the WCA");
});

test('unlink needs the confirm box and frees the claim', async ({ page }) => {
	const handle = await member(page);
	const wcaId = randomWcaId();
	await wcaAs(page, `wca_id=${wcaId}`);
	await claim(page);
	await expect(page.getByTestId('wca-claimed')).toBeVisible();

	await page.getByLabel(`Unlink ${wcaId} from my account`).check();
	await page.getByRole('button', { name: 'Unlink' }).click();
	await expect(page.getByTestId('wca-unlinked')).toHaveText(`Unlinked ${wcaId}.`);
	await expect(page.getByRole('link', { name: 'Claim my WCA ID' })).toBeVisible();

	await page.goto(`/u/${handle}`);
	await expect(page.getByTestId('wca-badge')).toHaveCount(0);
});

test('official ranks show fixture data and the WCA attribution', async ({ page }) => {
	// Test-only endpoint (TEST_AUTH + PGlite): imports the mock's fixture export.
	const res = await page.request.post('/api/test/wca-import', { data: {} });
	expect(res.ok()).toBe(true);

	await page.goto('/leaderboards/official?event=333&type=single');
	const table = page.getByTestId('official-table');
	await expect(table.getByRole('link', { name: /Ana Dela Cruz/ })).toHaveAttribute(
		'href',
		'https://www.worldcubeassociation.org/persons/2019DELA01'
	);
	await expect(table.locator('tbody tr')).toHaveCount(20);
	await expect(page.getByTestId('wca-attribution')).toHaveText(
		'This information is based on competition results owned and maintained by the World Cube Association, published at https://worldcubeassociation.org/results as of December 10, 2026.'
	);

	await page.getByRole('button', { name: 'Average' }).click();
	await expect(page).toHaveURL(/type=average/);
	await expect(table.locator('tbody tr').first()).toContainText('Ana Dela Cruz');

	await page.getByLabel('Event').selectOption('333oh');
	await expect(page).toHaveURL(/event=333oh/);
	await expect(table.locator('tbody tr')).toHaveCount(12);
});
