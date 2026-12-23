import { expect, test, type Page } from '@playwright/test';
import { expectNoSideways } from './helpers.ts';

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

test('the tabs switch between the Philippines, the world and the records', async ({ page }) => {
	expect((await page.request.post('/api/test/wca-import', { data: {} })).ok()).toBe(true);
	await page.goto('/leaderboards/official?event=333oh&type=average');
	const tabs = page.getByRole('navigation', { name: 'Rankings' });
	const table = page.getByTestId('official-table');
	await tabs.getByRole('link', { name: 'World' }).click();
	await expect(page.getByText('The world top 1,000')).toBeVisible();
	await expect(tabs.locator('[aria-current="page"]')).toHaveText('World');
	await expect(page.getByLabel('Event')).toHaveValue('333oh');
	const first = table.locator('tbody tr').first();
	await expect(first).toContainText('Fake Foreigner');
	await expect(first.getByText('USA').filter({ visible: true })).toHaveCount(1);
	await expect(first.locator('td').last()).toHaveText('13.20');
	await expect(first.locator('td').last()).toBeInViewport({ ratio: 1 });
	await expect(page.getByTestId('wca-attribution')).toBeVisible();

	// The filters stay in the world ranking.
	await page.getByRole('button', { name: 'Single' }).click();
	await expect(page).toHaveURL(/scope=world.*type=single/);
	await page.getByLabel('Event').selectOption('222');
	await expect(page).toHaveURL(/event=222&scope=world/);
	await expect(table.locator('tbody tr').first()).toContainText('USA');

	await tabs.getByRole('link', { name: 'Philippines' }).click();
	await expect(page).toHaveURL(/\/official\?event=222&type=single$/);
	await expect(table.locator('tbody tr').first()).toContainText('Ana Dela Cruz');
	await tabs.getByRole('link', { name: 'Records' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'WCA records' })).toBeVisible();
});

test('beside the ranking: the records of the event, and my own rank', async ({ page }) => {
	for (const job of ['wca-import', 'wca-records']) {
		expect((await page.request.post(`/api/test/${job}`, { data: {} })).ok()).toBe(true);
	}
	await page.goto('/leaderboards/official');
	const records = page.getByTestId('event-records');
	const mine = page.getByTestId('my-rank');
	await expect(records.getByRole('listitem')).toHaveCount(3);
	await expect(mine.getByRole('link', { name: 'Link my WCA ID' })).toBeVisible();
	await page.getByRole('button', { name: 'Average' }).click();
	await expect(records.getByRole('heading')).toHaveText(/average records$/);

	await member(page, 'ranked');
	const wcaId = randomWcaId();
	await wcaAs(page, `wca_id=${wcaId}`);
	await claim(page);
	await expect(page).toHaveURL(/result=claimed/);
	await page.goto('/leaderboards/official');
	await expect(mine).toContainText('You have no official');
});

test('records name their holders and play a video only on a click', async ({ page }) => {
	for (const job of ['wca-import', 'wca-records']) {
		expect((await page.request.post(`/api/test/${job}`, { data: {} })).ok()).toBe(true);
	}
	const requests: string[] = [];
	const blocked: string[] = [];
	page.on('console', (m) => {
		if (/content security policy/i.test(m.text())) blocked.push(m.text());
	});
	await page.route('https://www.youtube-nocookie.com/**', (route) => {
		requests.push(route.request().url());
		return route.fulfill({ contentType: 'text/html', body: '<p>player</p>' });
	});

	await page.goto('/leaderboards/records');
	const world = page.getByTestId('record-333-single-world');
	await expect(world).toContainText('7.20');
	await expect(world.getByRole('link', { name: 'Fake Foreigner' })).toHaveAttribute(
		'href',
		'https://www.worldcubeassociation.org/persons/2016FORE01'
	);
	// Only the first event starts open; the others show their singles and open on a click.
	const card = page.getByTestId('record-222');
	const holders = page.getByTestId('record-222-single-world').getByRole('link');
	await expect(card.locator('summary')).toContainText('World');
	await expect(card.locator('summary')).toContainText('Philippines');
	await expect(holders).toHaveCount(0);
	await card.locator('summary').click();
	await expect(holders).toHaveCount(2);
	await expect(page.getByTestId('record-222-single-ph')).toContainText(
		'Name follows after the next WCA export'
	);
	await expect(page.getByTestId('record-333mbf-average-world')).toHaveCount(0);
	await expect(page.getByTestId('wca-attribution')).toContainText('World Cube Association');
	await expectNoSideways(page);
	await expect(page.locator('iframe')).toHaveCount(0);
	expect(requests).toEqual([]);

	const play = page.getByRole('button', { name: /^Play video: 3x3x3 Cube single/ });
	await expect(play).toHaveCount(1);
	await play.click();
	const dialog = page.getByRole('dialog', { name: '3x3x3 Cube single, World record: 7.20' });
	await expect(dialog).toBeVisible();
	await expect(page.frameLocator('iframe').getByText('player')).toBeVisible();
	expect(requests).toEqual(['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']);
	await expect(dialog.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute(
		'href',
		'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
	);
	await dialog.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(page.locator('iframe')).toHaveCount(0);

	await play.click();
	await expect(page.locator('iframe')).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(page.locator('iframe')).toHaveCount(0);
	expect(blocked).toEqual([]);
});
