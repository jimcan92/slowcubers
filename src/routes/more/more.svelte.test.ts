import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { friendRequests } from '#lib/states/friends.svelte.ts';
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
const rows = () =>
	within(screen.getByRole('list'))
		.getAllByRole('link')
		.map((a) => [a.textContent?.trim(), a.getAttribute('href')]);
/** The line below the label of a card: what a screen reader says after its name. */
const detail = (name: string | RegExp) =>
	document.getElementById(screen.getByRole('link', { name }).getAttribute('aria-describedby')!)
		?.textContent;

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
	});

	it('leads a member to their pages', () => {
		open(ANA);
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['My profile', '/u/ana'],
			['Friends', '/friends'],
			['Settings', '/me/settings']
		]);
		expect(document.querySelector('.badge')).toBeNull();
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
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['Finish your profile', '/welcome']
		]);
	});

	it('offers to log in only when that is possible', () => {
		open({});
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube'],
			['Log in', '/login']
		]);
		cleanup();
		open({}, []);
		expect(rows()).toEqual([
			['Rankings', '/leaderboards/official'],
			['3D cube', '/cube']
		]);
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
				expect(rows().slice(0, 3)).toEqual([
					['Rankings', '/leaderboards/official'],
					['3D cube', '/cube'],
					['Two-hand timer', '/two-hand']
				]);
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
		expect(detail('Settings')).toBe('Account, privacy and data');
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

	it('has a drawing on every card, hidden from screen readers', () => {
		open(ANA);
		for (const card of screen.getAllByRole('listitem')) {
			expect(card.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
		}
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
