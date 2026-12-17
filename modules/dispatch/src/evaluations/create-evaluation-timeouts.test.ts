import { expect, test } from 'bun:test';
import { createEvaluationTimeouts } from './create-evaluation-timeouts.ts';

test('#record counts the timeouts of one item, apart from another item', () => {
  const timeouts = createEvaluationTimeouts();

  expect([timeouts.record('a'), timeouts.record('a'), timeouts.record('b')]).toStrictEqual([
    1, 2, 1,
  ]);
});

test('#clear starts the count of an item again', () => {
  const timeouts = createEvaluationTimeouts();

  timeouts.record('a');
  timeouts.record('a');
  timeouts.clear('a');

  expect(timeouts.record('a')).toBe(1);
});

test('#keepOnly forgets the count of each item that is not listed', () => {
  const timeouts = createEvaluationTimeouts();

  timeouts.record('a');
  timeouts.record('b');
  timeouts.keepOnly(['a']);

  expect([timeouts.record('a'), timeouts.record('b')]).toStrictEqual([2, 1]);
});
