import { expect, test } from 'bun:test';
import { compareSortKeys } from './compare-sort-keys.ts';

test.each([
  { case: 'a lower number', left: [0, 9], right: [1, 0] },
  { case: 'a lower second element', left: [0, 1], right: [0, 2] },
  { case: 'earlier text', left: ['apple'], right: ['banana'] },
  { case: 'false', left: [false], right: [true] },
  { case: 'a value', left: [5], right: [null] },
  { case: 'a key that ends first', left: [1], right: [1, 0] },
  { case: 'a boolean', left: [true], right: [0] },
  { case: 'a number', left: [99], right: ['0'] },
])('it sorts $case first', (row) => {
  expect([
    Math.sign(compareSortKeys(row.left, row.right)),
    Math.sign(compareSortKeys(row.right, row.left)),
  ]).toStrictEqual([-1, 1]);
});

test('it finds equal keys equal', () => {
  expect(compareSortKeys([0, 'a', null], [0, 'a', null])).toBe(0);
});
