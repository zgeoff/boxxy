import { expect, test } from 'bun:test';
import { makeAttemptRowFilter } from './make-attempt-row-filter.ts';

test.each([
  ['no rows', [], { startMs: 10, endMs: 20 }, []],
  ['a row at the start', [10], { startMs: 10, endMs: 20 }, [10]],
  ['a row at the end', [20], { startMs: 10, endMs: 20 }, []],
  ['a row before the start', [9], { startMs: 10, endMs: 20 }, []],
  ['rows on both sides of the window', [5, 12, 15, 25], { startMs: 10, endMs: 20 }, [12, 15]],
  ['an open window', [5, 12, 99], { startMs: 10, endMs: null }, [12, 99]],
  [
    'an untimed row between two kept rows',
    [12, null, 15],
    { startMs: 10, endMs: 20 },
    [12, null, 15],
  ],
  ['an untimed row before the first kept row', [null, 12], { startMs: 10, endMs: 20 }, [12]],
  ['an untimed row after the last kept row', [12, null], { startMs: 10, endMs: 20 }, [12, null]],
  ['an untimed row before a row outside', [12, null, 25], { startMs: 10, endMs: 20 }, [12, null]],
  ['an untimed row after a row outside', [5, null, 12], { startMs: 10, endMs: 20 }, [12]],
  ['only untimed rows', [null, null], { startMs: 10, endMs: 20 }, []],
])('it keeps the attempt rows of %s', (_, times, window, expected) => {
  const rows = times.map((at, index) => ({ index, at }));
  const kept = rows.filter(makeAttemptRowFilter(window));

  expect(kept.map((row) => row.at)).toStrictEqual(expected);
});

test('it keeps each kept untimed row in its place', () => {
  const rows = [
    { text: 'one', at: 12 },
    { text: 'two', at: null },
    { text: 'three', at: null },
    { text: 'four', at: 13 },
  ];

  const kept = rows.filter(makeAttemptRowFilter({ startMs: 10, endMs: 20 }));

  expect(kept).toStrictEqual(rows);
});

test('it answers an untimed row after a kept row as soon as it reads it', () => {
  const keep = makeAttemptRowFilter({ startMs: 10, endMs: 20 });

  keep({ at: 12 });

  expect(keep({ at: null })).toBeTrue();
});
