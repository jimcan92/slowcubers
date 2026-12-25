import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { friendRequests } from '#lib/states/friends.svelte.ts';
import { pwa } from '#lib/states/pwa.svelte.ts';
import { timer } from '#lib/states/timer.svelte.ts';
import { openMemberDb } from '#lib/timer/accounts.ts';
import { saveSolve, type NewSolve } from '#lib/timer/db.ts';
import { leaveSideways } from '#lib/utils/sideways.ts';
import More from './+page.svelte';

vi.mock('$app/state', () => ({ page: { route: { id: '/more' }, data: {} } }));

const ANA = {
	user: { id: 'u1', name: 'Ana' },
	profile: { handle: 'ana', displayName: 'Ana Reyes Cruz' }
};

function open(who: object, providers = ['google']) {
	const data = { user: null, profile: null, features: { providers }, ...who };
	render(More, { data, params: {}, form: null } as never);
}
/** The cards of each list. */
const lists = () =>
	screen.getAllByRole('list').map((list) =>
		within(list)
			.getAllByRole('link')
			.map((a) => [a.textContent?.trim(), a.getAttribute('href')])
	);
/** The link of a card. The legal links below have a "Privacy" too. */
const cardLink = (name: string | RegExp) => {
	const found = screen.getAllByRole('link', { name }).filter((a) => a.closest('li'));
	expect(found).toHaveLength(1);
	return found[0];
};
/** The line below the label of a card: what a screen reader says after its name. */
const detail = (name: string | RegExp) =>
	document.getElementById(cardLink(name).getAttribute('aria-describedby')!)?.textContent;

async function addSolves(userId: string, ...solves: Partial<NewSolve>[]) {
	const db = openMemberDb(userId);
	const base = {
		eventId: '333',
		sessionId: '333:default',
		penalty: 'none',
		scramble: 'R'
	} as const;
	const saved = [];
	for (const s of solves) saved.push(await saveSolve(db, { ...base, timeMs: 10_000, ...s }));
	return { db, saved };
}

describe('/more', () => {
	afterEach(() => {
		cleanup();
		friendRequests.count = 0;
		vi.restoreAllMocks();
	});

	const general = [
		['Rankings', '/leaderboards/official'],
		['3D cube', '/cube']
	];
	const account = [
		['My profile', '/u/ana'],
		['Friends', '/friends'],
		['Edit profile', '/me/profile'],
		['WCA ID', '/me/wca'],
		['Privacy', '/me/privacy'],
		['Theme', '/me/theme'],
		['Login', '/me/login'],
		['Your data', '/me/data']
	];

	it('leads a member to their pages, in a section of their own', () => {
		open(ANA);
		expect(lists()).toEqual([general, account]);
		const section = screen.getByRole('region', { name: 'Account' });
		expect(within(section).getByRole('heading', { level: 2, name: 'Account' })).toBeTruthy();
		expect(section.contains(screen.getAllByRole('list')[1])).toBe(true);
		expect(document.querySelector('.badge')).toBeNull();
	});

	it('leads only an admin to the app usage', () => {
		open({ ...ANA, profile: { ...ANA.profile, role: 'admin' } });
		expect(lists()).toEqual([general, [...account, ['App usage', '/admin']]]);
		expect(detail('App usage')).toBe('How many people use SlowCubers');
		cleanup();
		open({ ...ANA, profile: { ...ANA.profile, role: 'mod' } });
		expect(lists()).toEqual([general, account]);
	});

	it('offers a member the app while it can be installed', () => {
		const install = () => screen.queryByRole('button', { name: 'Install' });
		open(ANA);
		expect(install()).toBeNull();
		cleanup();
		vi.spyOn(pwa, 'install', 'get').mockReturnValue('prompt');
		open(ANA);
		expect(screen.getByRole('region', { name: 'Account' }).contains(install())).toBe(true);
		install()!.click();
		expect(pwa.dialog).toBe(true);
		pwa.dialog = false;
		cleanup();
		open({});
		expect(install()).toBeNull();
	});

	it('says on Login that the Facebook link was removed', () => {
		open({ ...ANA, profile: { ...ANA.profile, notice: 'fb_removed' } });
		expect(detail('Login')).toBe('Your Facebook link was removed');
	});

	it('describes every card of both lists with a line of its own', () => {
		open(ANA);
		const ids = screen
			.getAllByRole('listitem')
			.map((card) => within(card).getByRole('link').getAttribute('aria-describedby')!);
		expect(new Set(ids).size).toBe(general.length + account.length);
		for (const id of ids) expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
	});

	it('counts friend requests on Friends, and says what the number is', () => {
		friendRequests.count = 12;
		open(ANA);
		const friends = screen.getByRole('link', { name: /^Friends\s*, 12 friend requests$/ });
		expect(friends.querySelector('.badge')?.textContent?.trim()).toBe('9+');
		expect(document.querySelectorAll('.badge')).toHaveLength(1);
	});

	it('leads a login without a profile to the page that makes one', () => {
		open({ user: ANA.user });
		expect(lists()).toEqual([[...general, ['Finish your profile', '/welcome']]]);
	});

	it('offers to log in only when that is possible', () => {
		open({});
		expect(lists()).toEqual([[...general, ['Log in', '/login']]]);
		expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
		cleanup();
		open({}, []);
		expect(lists()).toEqual([general]);
	});

	describe('on a touch screen', () => {
		beforeEach(() => {
			const real = matchMedia;
			vi.stubGlobal('matchMedia', (query: string) =>
				query === '(any-pointer: coarse)'
					? Object.assign(new EventTarget(), { matches: true })
					: real(query)
			);
		});
		afterEach(() => vi.unstubAllGlobals());

		it('has the two-hand timer after the cube, for everyone', () => {
			for (const who of [{}, { user: ANA.user }, ANA]) {
				open(who, []);
				// At once, so nothing jumps.
				expect(lists()[0].slice(0, 3)).toEqual([...general, ['Two-hand timer', '/two-hand']]);
				expect(detail('Two-hand timer')).toBe('Use the phone like a Stackmat');
				const card = screen.getByRole('link', { name: 'Two-hand timer' }).closest('li')!;
				expect(card.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
				cleanup();
			}
		});

		it('its tap asks for full screen, that of another card does not', async () => {
			const ask = vi.fn(async () => {});
			Object.assign(document.documentElement, { requestFullscreen: ask });
			open({});
			const stay = (e: Event) => e.preventDefault();
			for (const [name, times] of [
				['3D cube', 0],
				['Two-hand timer', 1]
			] as const) {
				const link = screen.getByRole('link', { name });
				link.addEventListener('click', stay);
				link.click();
				expect(ask).toHaveBeenCalledTimes(times);
			}
			await leaveSideways();
			Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
		});
	});

	it('says what each page is for', () => {
		open(ANA);
		expect(detail('Rankings')).toBe('World and Philippines, all events');
		expect(detail('3D cube')).toBe('Turn it, scramble it, watch it solve');
		expect(detail('Friends')).toBe('Compare your times');
		expect(detail('Edit profile')).toBe('Name, country and place');
		expect(detail('WCA ID')).toBe('Your official results');
		expect(detail('Privacy')).toBe('What others can see');
		expect(detail('Theme')).toBe('Colours of the app');
		expect(detail('Login')).toBe('Login methods and log out');
		expect(detail('Your data')).toBe('Download or delete');
		cleanup();
		open({ user: ANA.user });
		expect(detail('Finish your profile')).toBe('Keep your solves on all devices');
		cleanup();
		open({});
		expect(detail('Log in')).toBe('Keep your solves on all devices');
	});

	it('shows friend requests in the line too, but reads them out once', () => {
		friendRequests.count = 1;
		open(ANA);
		const link = screen.getByRole('link', { name: /^Friends\s*, 1 friend request$/ });
		expect(link.hasAttribute('aria-describedby')).toBe(false);
		expect(link.closest('li')?.textContent).toMatch(/1 friend request$/);
	});

	it('has its own drawing on every card, hidden from screen readers', () => {
		open({ ...ANA, profile: { ...ANA.profile, role: 'admin' } });
		const drawings = new Set<string>();
		for (const card of screen.getAllByRole('listitem')) {
			const found = card.querySelectorAll('svg[aria-hidden="true"]');
			expect(found).toHaveLength(1);
			expect(found[0].childElementCount).toBeGreaterThan(0);
			drawings.add(found[0].innerHTML);
		}
		expect(drawings.size).toBe(general.length + account.length + 1);
		const profile = screen.getByRole('link', { name: 'My profile' }).closest('li')!;
		expect(profile.querySelector('svg text')?.textContent).toBe('AC');
	});

	describe('My profile', () => {
		// The timer syncs a member's solves.
		beforeEach(() => vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline'))));
		afterEach(() => vi.unstubAllGlobals());

		const member = (id: string) => ({ ...ANA, user: { id, name: 'Ana' } });

		it('has the best 3x3 of all sessions, whichever event the timer shows', async () => {
			const { db, saved } = await addSolves(
				'best',
				{ timeMs: 12_310, sessionId: 'other' },
				{ timeMs: 11_000, penalty: 'plus2' },
				{ timeMs: 9000, penalty: 'dnf' },
				{ timeMs: 3000, eventId: '222' },
				{ timeMs: 8000 }
			);
			await db.solves.update(saved[4].clientId, { deleted: true });
			db.close();
			await timer.setAccount('best');
			await timer.selectEvent('222');
			open(member('best'));
			// Nothing to correct later: the line is empty until the time is known.
			expect(detail('My profile')).toBe('');
			await vi.waitFor(() => expect(detail('My profile')).toBe('3x3 best 12.31'));

			await timer.selectEvent('333');
			await timer.addSolve({ timeMs: 7770, penalty: 'none', inspectionMs: null }, 'R');
			await vi.waitFor(() => expect(detail('My profile')).toBe('3x3 best 7.77'));
		});

		it('is a public page without a 3x3 time', async () => {
			const { db } = await addSolves('none', { penalty: 'dnf' }, { eventId: '222' });
			db.close();
			await timer.setAccount('none');
			open(member('none'));
			await vi.waitFor(() => expect(detail('My profile')).toBe('Your public page'));
		});

		it('is a public page when the solves cannot be read', async () => {
			const init = vi.spyOn(timer, 'init').mockRejectedValue(new Error('no database'));
			open(member('broken'));
			await vi.waitFor(() => expect(detail('My profile')).toBe('Your public page'));
			init.mockRestore();
		});
	});

	it('has the legal links', () => {
		open({});
		const legal = screen.getByRole('navigation', { name: 'Legal' });
		expect(within(legal).getByRole('link', { name: 'Privacy' })).toBeTruthy();
	});
});
