import { describe, expect, it } from 'vitest';
import { safeNext, withNext } from './next.ts';

const code = 'AbCdEfGhIjKlMnOpQrStUv-_';

describe('safeNext', () => {
	it.each(['/friends', '/friends/ana_cubes', `/friends/add/${code}`, '/leaderboards/friends'])(
		'returns to %s',
		(path) => {
			expect(safeNext(path)).toBe(path);
			expect(withNext('/login', path)).toBe(`/login?next=${encodeURIComponent(path)}`);
		}
	);

	it.each([
		'',
		'/',
		'//evil.test',
		'//evil.test/friends',
		'https://evil.test/friends',
		'/\\evil.test',
		'/friends//evil.test',
		'/friends/../me/data',
		'/friends\n',
		'/friends?x=1',
		`/friends/add/${code}x`,
		'javascript:alert(1)',
		'/me/data'
	])('ignores %j', (path) => {
		expect(safeNext(path)).toBeNull();
		expect(withNext('/welcome', path)).toBe('/welcome');
	});
});
