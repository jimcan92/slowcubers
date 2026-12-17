import { describe, expect, it } from 'vitest';
import { formatExportDate, formatWcaResult, wcaAttribution, wcaPersonUrl } from './format.ts';

describe('attribution', () => {
	it('matches the wording the WCA export requires', () => {
		expect(wcaAttribution('2026-12-17')).toBe(
			'This information is based on competition results owned and maintained by the World Cube Association, published at https://worldcubeassociation.org/results as of December 17, 2026.'
		);
	});

	it('accepts the export timestamp formats', () => {
		expect(formatExportDate('2026-12-17T00:30:33Z')).toBe('December 17, 2026');
		expect(formatExportDate('2026-01-02')).toBe('January 2, 2026');
		expect(formatExportDate(new Date(Date.UTC(2025, 6, 4)))).toBe('July 4, 2025');
	});
});

describe('formatWcaResult', () => {
	it('formats centiseconds', () => {
		expect(formatWcaResult('333', 853, 'single')).toBe('8.53');
		expect(formatWcaResult('333', 8653, 'average')).toBe('1:26.53');
		expect(formatWcaResult('333', 6000, 'single')).toBe('1:00.00');
	});

	it('formats fewest moves and multi-blind', () => {
		expect(formatWcaResult('333fm', 22, 'single')).toBe('22');
		expect(formatWcaResult('333fm', 2433, 'average')).toBe('24.33');
		// 0DDTTTTTMM: 99-DD = 9 difference, 3600 s, 1 missed -> 10/11 in 1:00:00
		expect(formatWcaResult('333mbf', 900360001, 'single')).toBe('10/11 60:00');
	});

	it('handles no result, DNF and DNS', () => {
		expect(formatWcaResult('333', 0, 'average')).toBeNull();
		expect(formatWcaResult('333', null, 'average')).toBeNull();
		expect(formatWcaResult('333', -1, 'single')).toBe('DNF');
		expect(formatWcaResult('333', -2, 'single')).toBe('DNS');
	});

	it('links to the WCA person page', () => {
		expect(wcaPersonUrl('2019DELA01')).toBe(
			'https://www.worldcubeassociation.org/persons/2019DELA01'
		);
	});
});
