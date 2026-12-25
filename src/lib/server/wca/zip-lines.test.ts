import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { zipLines } from './import.ts';

const ENTRY = 'rows.tsv';
const ROWS = 5000;
const expected = Array.from({ length: ROWS }, (_, i) => `${i}\tJosé Peñaflor 魔方\t_Asia`);

let dir: string;
let zip: string;

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'wca-lines-'));
	zip = join(dir, 'rows.zip');
	writeFileSync(join(dir, ENTRY), expected.join('\n') + '\n');
	writeFileSync(join(dir, 'crlf.tsv'), 'a\tb\r\nc\td');
	const r = spawnSync('python3', ['-I', '-m', 'zipfile', '-c', zip, ENTRY, 'crlf.tsv'], {
		cwd: dir,
		encoding: 'utf8'
	});
	if (r.status !== 0) throw new Error(`zip failed: ${r.error?.message ?? r.stderr}`);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('zipLines', () => {
	// The import saves a batch between lines; unzip can end meanwhile. Node's readline iterator
	// then threw "readline was closed" and the nightly job failed.
	it('gives every line when the reader is slower than unzip', async () => {
		const lines: string[] = [];
		for await (const line of zipLines(zip, ENTRY)) {
			lines.push(line);
			if (lines.length % 500 === 0) await new Promise((r) => setTimeout(r, 5));
		}
		expect(lines).toEqual(expected);
	});

	it('drops the CR and keeps a last line without a newline', async () => {
		const lines: string[] = [];
		for await (const line of zipLines(zip, 'crlf.tsv')) lines.push(line);
		expect(lines).toEqual(['a\tb', 'c\td']);
	});

	it('can stop early', async () => {
		for await (const line of zipLines(zip, ENTRY)) {
			expect(line).toBe(expected[0]);
			break;
		}
	});

	it('fails when the entry is missing', async () => {
		await expect(async () => {
			for await (const line of zipLines(zip, 'missing.tsv')) void line;
		}).rejects.toThrow('unzip missing.tsv failed');
	});
});
