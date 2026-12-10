import { expect, test } from 'bun:test';
import { pickP99 } from './pick-p99.ts';

test.each([
  { count: 0, p99: 0 },
  { count: 1, p99: 1 },
  { count: 25, p99: 25 },
  { count: 100, p99: 99 },
  { count: 101, p99: 100 },
])('it picks $p99 as the p99 of the samples 1 to $count', (row) => {
  const samples = Array.from({ length: row.count }, (_, index) => row.count - index);

  expect(pickP99(samples)).toBe(row.p99);
});
