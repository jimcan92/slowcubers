import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { friendRequests } from './friends.svelte.ts';

const answer = (count: number) => new Response(JSON.stringify({ count }));
const fetching = vi.fn<typeof fetch>();

beforeEach(async () => {
	vi.useFakeTimers();
	vi.stubGlobal('fetch', fetching);
	fetching.mockReset();
	await friendRequests.check(null);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('asks for the logged-in member only, at most once a minute', async () => {
	expect(fetching).not.toHaveBeenCalled();
	fetching.mockResolvedValue(answer(2));
	await friendRequests.check('ana');
	expect(friendRequests.count).toBe(2);
	expect(fetching.mock.calls[0]).toEqual([
		'/api/friends/requests',
		{ headers: { 'x-slowcubers-user': 'ana' } }
	]);
	await friendRequests.check('ana');
	expect(fetching).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(60_000);
	fetching.mockResolvedValue(answer(3));
	await friendRequests.check('ana');
	expect(friendRequests.count).toBe(3);
});

it('forgets the number of the member before, also when their answer comes late', async () => {
	let late = (_: Response) => {};
	fetching.mockReturnValueOnce(new Promise((done) => (late = done)));
	const first = friendRequests.check('ana');
	await friendRequests.check(null);
	late(answer(7));
	await first;
	expect(friendRequests.count).toBe(0);
});

it('stays quiet when the server cannot be reached', async () => {
	fetching.mockRejectedValue(new TypeError('offline'));
	await friendRequests.check('ben');
	expect(friendRequests.count).toBe(0);
});
