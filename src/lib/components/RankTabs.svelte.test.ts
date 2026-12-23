import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import RankTabs from './RankTabs.svelte';

afterEach(cleanup);
const hrefs = () => screen.getAllByRole('link').map((a) => a.getAttribute('href'));

it('keeps the event and type between the Philippines, the world and friends', () => {
	render(RankTabs, { current: 'world', event: '333oh', type: 'average' });
	expect(hrefs()).toEqual([
		'/leaderboards/official?event=333oh&type=average',
		'/leaderboards/official?scope=world&event=333oh&type=average',
		'/leaderboards/records',
		'/leaderboards/friends?event=333oh&type=average'
	]);
	expect(screen.getByRole('link', { name: 'World' }).getAttribute('aria-current')).toBe('page');
});

it('has plain links on the records page', () => {
	render(RankTabs, { current: 'records' });
	expect(hrefs()).toEqual([
		'/leaderboards/official',
		'/leaderboards/official?scope=world',
		'/leaderboards/records',
		'/leaderboards/friends'
	]);
});
