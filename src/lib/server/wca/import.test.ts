import { describe, expect, it } from 'vitest';
import { headerIndex, metadataSchema, parseTsvLine, toResult } from './import.ts';

describe('TSV parsing', () => {
	it('splits on tabs and drops a trailing CR', () => {
		expect(parseTsvLine('Ana Dela Cruz\tf\t2019DELA01\t1\tPhilippines\r')).toEqual([
			'Ana Dela Cruz',
			'f',
			'2019DELA01',
			'1',
			'Philippines'
		]);
		expect(parseTsvLine('a\t\tc')).toEqual(['a', '', 'c']);
	});

	it('finds columns by name in any order and rejects missing ones', () => {
		const header = parseTsvLine('name\tgender\twca_id\tsub_id\tcountry_id');
		expect(headerIndex(header, ['wca_id', 'country_id'], 'persons')).toEqual({
			wca_id: 2,
			country_id: 4
		});
		expect(() => headerIndex(header, ['id'], 'persons')).toThrow(/missing column id/);
	});

	it('treats 0, negatives and blanks as no result', () => {
		expect(toResult('853')).toBe(853);
		expect(toResult('0')).toBeNull();
		expect(toResult('-1')).toBeNull();
		expect(toResult('')).toBeNull();
		expect(toResult('1.5')).toBeNull();
	});

	it('accepts the v2 export metadata only', () => {
		const ok = {
			export_date: '2026-12-17T00:30:33Z',
			export_version: 'v2.0.2',
			tsv_url: 'https://www.worldcubeassociation.org/export/results/v2/tsv'
		};
		expect(metadataSchema.safeParse(ok).success).toBe(true);
		expect(metadataSchema.safeParse({ ...ok, export_version: 'v3.0.0' }).success).toBe(false);
		const { export_version: _v, ...bare } = ok;
		expect(metadataSchema.safeParse(bare).success).toBe(true);
		expect(metadataSchema.safeParse({ ...bare, export_format_version: '2.0.2' }).success).toBe(
			true
		);
		expect(metadataSchema.safeParse({ ...bare, export_format_version: '3.0.0' }).success).toBe(
			false
		);
		expect(metadataSchema.safeParse({ ...ok, tsv_url: undefined }).success).toBe(false);
	});
});
