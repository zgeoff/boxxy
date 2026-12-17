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
