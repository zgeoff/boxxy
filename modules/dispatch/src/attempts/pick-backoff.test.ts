import { expect, test } from 'bun:test';
import { pickBackoff } from './pick-backoff.ts';

test.each([
  { earlier: 0, previous: undefined, backoff: { returns: 1, until: 61_000 } },
  { earlier: 1, previous: { returns: 1, until: 61_000 }, backoff: { returns: 2, until: 121_000 } },
  { earlier: 3, previous: { returns: 3, until: 0 }, backoff: { returns: 4, until: 481_000 } },
  { earlier: 4, previous: { returns: 4, until: 0 }, backoff: { returns: 5, until: 901_000 } },
  { earlier: 9, previous: { returns: 9, until: 0 }, backoff: { returns: 10, until: 901_000 } },
])('it backs a pool off after $earlier earlier returns in a row', (row) => {
  expect(pickBackoff(row.previous, 1000)).toStrictEqual(row.backoff);
});
