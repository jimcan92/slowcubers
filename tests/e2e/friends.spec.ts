import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { accountItem, expectNoSideways, isPhone } from './helpers.ts';

const rand = () => Math.random().toString(36).slice(2, 8);

interface Member {
	handle: string;
	displayName: string;
	page: Page;
}

async function signIn(page: Page, displayName: string, ageBracket = '18_plus') {
	const handle = `${displayName
		.toLowerCase()
		.replace(/[^a-z]/g, '')
		.slice(0, 13)}_${rand()}`;
	const res = await page.request.post('/api/test/login', {
		data: {
			email: `${handle}@test.invalid`,
			name: `Real ${handle}`,
			handle,
			displayName,
			ageBracket
		}
	});
	expect(res.ok()).toBe(true);
	return handle;
}

/** Another member, in their own browser. */
async function other(browser: Browser, displayName: string, age?: string): Promise<Member> {
	const { viewport } = test.info().project.use;
	const page = await (await browser.newContext({ viewport })).newPage();
	return { handle: await signIn(page, displayName, age), displayName, page };
}

/** The page has a server render: buttons work once the browser has taken over. */
async function open(page: Page, path = '/friends') {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
}

async function send(page: Page, handle: string) {
	await page.getByTestId('add').getByLabel('Their exact handle').fill(handle);
	await page.getByRole('button', { name: 'Send request' }).click();
}

const NEUTRAL = 'If that member accepts requests, they will see yours.';

async function addSolves(request: APIRequestContext, times: number[], eventId = '333') {
	const res = await request.post('/api/solves/sync', {
		data: {
			solves: times.map((timeMs, i) => ({
				clientId: crypto.randomUUID(),
				eventId,
				sessionId: 'one',
				timeMs,
				penalty: 'none',
				scramble: "R U R' U' F2 D2 L2 B R2",
				source: 'timer',
				// Yesterday: friends do not see today's.
				createdAt: Date.now() - 86_400_000 - 600_000 + i * 20_000
			}))
		}
	});
	expect(res.ok()).toBe(true);
}

async function expectNoViolations(page: Page) {
	const { violations } = await new AxeBuilder({ page }).analyze();
	const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
	expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
		[]
	);
}

test('two members become friends and see only what the other shares', async ({ page, browser }) => {
	test.setTimeout(90_000);
	const ana = await signIn(page, 'Ana');
	const ben = await other(browser, 'Ben');
	await addSolves(page.request, [21_000]);
	await addSolves(ben.page.request, [12_340, 13_000, 14_000, 15_000, 16_000]);

	await open(page);
	await send(page, `@${ben.handle.toUpperCase()}`);
	await expect(page.getByTestId('add').getByRole('status')).toHaveText(NEUTRAL);
	await expect(page.getByTestId('add').getByLabel('Their exact handle')).toHaveValue('');
	await expect(page.getByTestId('sent')).toContainText(`@${ben.handle}`);

	// Ben gets a number on "Me", or on "More" on phones, and answers.
	await ben.page.goto('/stats');
	const me = accountItem(ben.page);
	await expect(me).toContainText('1 friend request');
	await open(ben.page);
	await ben.page.getByRole('button', { name: `Accept @${ana}` }).click();
	await expect(ben.page.getByText(`You and @${ana} are now friends.`)).toBeVisible();
	await expect(ben.page.getByTestId('received')).toHaveCount(0);
	await expect(me).toHaveText(isPhone(ben.page) ? 'More' : 'Me');

	// Asked once, with everything off.
	const prompt = ben.page.getByTestId('sharing-prompt');
	for (const box of await prompt.getByRole('checkbox').all()) await expect(box).not.toBeChecked();
	await open(page, `/friends/${ben.handle}`);
	await expect(page.getByTestId('nothing-shared')).toBeVisible();

	await prompt.getByLabel('My best times').check();
	await prompt.getByRole('button', { name: 'Save my choice' }).click();
	await expect(prompt).toHaveCount(0);
	await expect(ben.page.getByLabel('My best times')).toBeChecked();

	await page.reload();
	await expect(page.getByTestId('friend-bests')).toContainText('12.34');
	await expect(page.getByTestId('friend-bests')).toContainText('14.00');
	await expect(page.getByTestId('friend-solves')).toHaveCount(0);
	const html = await page.content();
	expect(html.includes(`Real ${ben.handle}`)).toBe(false);
	expect(html.match(/shareSolves|F2 D2 L2/)).toBeNull();

	await open(page, '/leaderboards/friends');
	const table = page.getByTestId('friends-table');
	await expect(table.locator('tbody tr')).toHaveText([
		/1\s*Ben\s*12\.34/,
		/2\s*Ana\s*You\s*21\.00/
	]);
	await page.getByRole('button', { name: 'Ao5' }).click();
	await expect(table.locator('tbody tr')).toHaveText([/1\s*Ben\s*14\.00/]);

	// "Keep everything off" ends the question too.
	await open(page);
	await page.getByRole('button', { name: 'Keep everything off' }).click();
	await expect(page.getByTestId('sharing-prompt')).toHaveCount(0);
	await expect(page.getByLabel('My best times')).not.toBeChecked();

	// Unfriending asks first, and closes the friend's page.
	const unfriend = ben.page.getByRole('button', { name: `Unfriend @${ana}` });
	await unfriend.click();
	await ben.page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
	await unfriend.click();
	await ben.page.getByRole('dialog').getByRole('button', { name: 'Unfriend' }).click();
	await expect(ben.page.getByTestId('friends')).toContainText('No friends yet');
	expect((await page.goto(`/friends/${ben.handle}`))!.status()).toBe(404);
	expect((await page.goto('/friends/nobody_at_all'))!.status()).toBe(404);
	await ben.page.context().close();
});

test('declining and blocking look like waiting to the sender', async ({ page, browser }) => {
	const ana = await signIn(page, 'Ana');
	const ben = await other(browser, 'Ben');
	await open(page);
	await send(page, ben.handle);
	await expect(page.getByTestId('sent')).toBeVisible();
	const before = await page.getByTestId('sent').innerText();

	await open(ben.page);
	await ben.page.getByRole('button', { name: `Decline and block @${ana}` }).click();
	await ben.page.getByRole('dialog').getByRole('button', { name: 'Decline and block' }).click();
	await expect(ben.page.getByTestId('blocked')).toContainText(`@${ana}`);
	await expect(ben.page.getByTestId('received')).toHaveCount(0);

	// By handle too, with one answer whether the member exists or not.
	const blocked = ben.page.getByTestId('blocked');
	await blocked.getByLabel('Their exact handle').fill('nobody_at_all');
	await blocked.getByRole('button', { name: 'Block member' }).click();
	await expect(blocked.getByRole('status')).toHaveText(
		'If @nobody_at_all is a member, they are blocked now. They are not told.'
	);
	await expect(blocked.getByLabel('Their exact handle')).toHaveValue('');

	await open(page);
	expect(await page.getByTestId('sent').innerText()).toBe(before);
	await send(page, ben.handle);
	await expect(page.getByTestId('add').getByRole('status')).toHaveText(NEUTRAL);
	await send(page, 'nobody_at_all');
	await expect(page.getByTestId('add').getByLabel('Their exact handle')).toHaveValue('');
	await expect(page.getByTestId('add').getByRole('status')).toHaveText(NEUTRAL);

	await send(page, 'no!');
	await expect(page.getByTestId('add').getByRole('alert')).toContainText('Use 3 to 20');
	await expect(page.getByTestId('add').getByLabel('Their exact handle')).toHaveValue('no!');
	await ben.page.context().close();
});

test('a friend link leads a new visitor through the onboarding and back', async ({
	page,
	browser
}) => {
	const kid = await other(browser, 'Kid', '13_17');
	await open(kid.page);
	await expect(kid.page.getByLabel('Only people with my friend link or QR code')).toBeChecked();
	const link = await kid.page.getByLabel('My friend link', { exact: true }).inputValue();
	const path = new URL(link).pathname;
	await expect(kid.page.getByRole('img', { name: 'QR code of my friend link' })).toBeVisible();

	await page.goto(path);
	await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
	const handle = `new_${rand()}`;
	const res = await page.request.post('/api/test/login', {
		data: { email: `${handle}@test.invalid`, name: 'New' }
	});
	expect(res.ok()).toBe(true);
	await page.goto(path);
	await expect(page).toHaveURL(`/welcome?next=${encodeURIComponent(path)}`);
	await page.getByLabel('Handle').fill(handle);
	await page.getByLabel('Display name').fill('Newbie');
	await page.getByLabel('18 or older').check();
	await page.getByLabel('Region').selectOption('070000000');
	await page.getByLabel(/I have read the privacy notice/).check();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page).toHaveURL(path);

	await expect(page.getByTestId('link-owner')).toHaveText('Kid');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Send friend request' }).click();
	await expect(page.getByRole('main').getByRole('status')).toHaveText(NEUTRAL);

	await kid.page.reload();
	await kid.page.waitForLoadState('networkidle');
	await expect(kid.page.getByTestId('received')).toContainText(`@${handle}`);

	// The old link dies with a reset.
	await kid.page.getByRole('button', { name: 'Reset' }).click();
	await kid.page.getByRole('dialog').getByRole('button', { name: 'Make a new link' }).click();
	await expect(kid.page.getByLabel('My friend link', { exact: true })).not.toHaveValue(link);
	expect((await page.goto(path))!.status()).toBe(404);
	await expect(page.getByText('This friend link does not work anymore.')).toBeVisible();
	await kid.page.context().close();
});

test('login does not follow a return path it does not know', async ({ page }) => {
	await signIn(page, 'Ana');
	const res = await page.request.get('/welcome?next=//evil.test', { maxRedirects: 0 });
	expect(res.status()).toBe(303);
	expect(res.headers()['location']).toBe('/');
});

test('friends pages are not cached, and offline they say why', async ({ page, context }) => {
	await signIn(page, 'Ana');
	await page.goto('/');
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
	for (const path of ['/friends', '/leaderboards/friends', '/friends/__data.json', '/%66riends']) {
		const res = await page.request.get(path);
		expect(res.headers()['cache-control'], path).toBe('private, no-store');
	}
	await open(page, '/leaderboards/friends');
	await expect(page.getByText('No friends yet')).toBeVisible();
	await page.getByRole('link', { name: 'Add a friend' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Friends' })).toBeVisible();
	const cached = await page.evaluate(async () => {
		const urls: string[] = [];
		for (const name of await caches.keys()) {
			for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
		}
		return urls.filter((u) => /friends/.test(new URL(u).pathname));
	});
	expect(cached).toEqual([]);

	await context.setOffline(true);
	await page.goto('/friends');
	await expect(page.getByText('That page needs an internet connection.')).toBeVisible();
	await expect(page).toHaveURL(/:\d+\/$/);
});

test('the friends ranking explains itself when logged out', async ({ page }) => {
	await page.goto('/leaderboards/official?event=222&type=average');
	await page.getByRole('navigation', { name: 'Rankings' }).getByText('Friends').click();
	await expect(page.getByText('Compare times with friends')).toBeVisible();
	await page.getByRole('main').getByRole('link', { name: 'Log in' }).click();
	await expect(page).toHaveURL('/login?next=%2Fleaderboards%2Ffriends');
});

test('the notices say what others see and how long requests are kept', async ({ page }) => {
	const text = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
	await page.goto('/privacy');
	expect(await text()).toContain(
		'Friend requests that were not accepted: erased within 32 days after they were sent or declined.'
	);
	await page.goto('/privacy/kids');
	expect(await text()).toContain(
		'People who are not your friends can see your display name, handle, best times and your city ' +
			'or province, or your country if you live outside the Philippines. If you link your WCA ' +
			'ID, they also see that ID and your official WCA results, unless you hide it in Settings.'
	);
	await signIn(page, 'fr_help');
	await page.goto('/friends');
	await expect(page.getByText('New best times show right away.')).toBeVisible();
});

test('settings lead to friends', async ({ page }) => {
	await signIn(page, 'Ana');
	await open(page, '/me/settings');
	await page.getByRole('link', { name: 'Friends and sharing' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Friends' })).toBeVisible();
	await expect(accountItem(page)).toHaveAttribute('aria-current', 'page');
});

test('every friends page fits the screen and has no serious a11y violations', async ({
	page,
	browser
}) => {
	test.setTimeout(180_000);
	const ana = await signIn(page, 'Ana Marie');
	const ben = await other(browser, 'Benedicto Longname Dela Cruz the Third');
	const cat = await other(browser, 'Cat');
	const dan = await other(browser, 'Dan');
	const eve = await other(browser, 'Eve');
	await addSolves(page.request, [15_120, 14_870, 16_020, 15_500, 14_990]);
	await addSolves(ben.page.request, [12_340, 13_000, 61_000, 15_000, 16_000]);
	await addSolves(ben.page.request, [4_120], '222');
	const post = async (who: Page, action: string, form: Record<string, string>) => {
		const origin = new URL(test.info().project.use.baseURL!).origin;
		const res = await who.request.post(`/friends?/${action}`, { form, headers: { origin } });
		expect(res.ok()).toBe(true);
	};
	await post(page, 'request', { handle: ben.handle });
	await post(ben.page, 'accept', { handle: ana });
	await post(ben.page, 'sharing', { bests: 'on', activity: 'on', solves: 'on' });
	await post(cat.page, 'request', { handle: ana });
	await post(page, 'request', { handle: dan.handle });
	await post(eve.page, 'request', { handle: ana });
	await post(page, 'block', { handle: eve.handle });

	await open(ben.page);
	const code = new URL(await ben.page.getByLabel('My friend link', { exact: true }).inputValue())
		.pathname;
	const pages = [
		['friends', '/friends'],
		['friend', `/friends/${ben.handle}`],
		['board', '/leaderboards/friends'],
		['add-by-link', code]
	];
	const shots = process.env.FRIENDS_SHOTS;
	const sizes = isPhone(page) ? [320, 360] : [1280];
	for (const width of sizes) {
		await page.setViewportSize({ width, height: 800 });
		for (const theme of ['light', 'dark']) {
			for (const [name, path] of pages) {
				await page.goto('/');
				await page.evaluate(
					(t) => localStorage.setItem('slowcubers:theme', t),
					`slowcubers-${theme}`
				);
				await open(page, path);
				await expect(page.locator('html')).toHaveAttribute('data-theme', `slowcubers-${theme}`);
				await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
				await expectNoSideways(page);
				await expectNoViolations(page);
				if (shots) {
					await page.screenshot({ path: `${shots}/${name}-${width}-${theme}.png`, fullPage: true });
				}
			}
		}
	}
	for (const m of [ben, cat, dan, eve]) await m.page.context().close();
});
