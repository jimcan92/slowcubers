import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageOf, best, bestAverage, formatResult } from '../src/lib/timer/stats.ts';

test('ao5 drops best and worst', () => {
	assert.equal(averageOf([10000, 12000, 11000, 9000, 20000], 5), 11000);
});

test('ao5 survives one DNF but not two', () => {
	assert.equal(averageOf([10000, null, 11000, 9000, 12000], 5), 11000);
	assert.equal(averageOf([10000, null, 11000, null, 12000], 5), null);
});

test('ao5 needs five solves and uses the latest five', () => {
	assert.equal(averageOf([10000, 11000], 5), undefined);
	assert.equal(averageOf([99999, 10000, 10000, 10000, 10000, 10000], 5), 10000);
});

test('ao12 trims one each side', () => {
	const r = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((s) => s * 1000);
	assert.equal(averageOf(r, 12), 6500);
});

test('best and best average', () => {
	assert.equal(best([12000, null, 9000]), 9000);
	assert.equal(best([null]), null);
	assert.equal(bestAverage([20000, 20000, 20000, 10000, 10000, 10000, 10000], 5), 10000);
});

test('formatting', () => {
	assert.equal(formatResult(9876), '9.87');
	assert.equal(formatResult(65432), '1:05.43');
	assert.equal(formatResult(null), 'DNF');
	assert.equal(formatResult(undefined), '–');
});
