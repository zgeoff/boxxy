import { expect, test } from 'bun:test';
import { createEvaluationTimeouts } from './create-evaluation-timeouts.ts';

test('#record counts the timeouts of one item, apart from another item', () => {
  const timeouts = createEvaluationTimeouts();

  timeouts.record('a');
  timeouts.record('a');
  timeouts.record('b');

  expect([timeouts.read('a'), timeouts.read('b'), timeouts.read('c')]).toStrictEqual([2, 1, 0]);
});

test('#clear starts the count of an item again', () => {
  const timeouts = createEvaluationTimeouts();

  timeouts.record('a');
  timeouts.record('a');
  timeouts.clear('a');

  expect(timeouts.read('a')).toBe(0);
});

test('#keepOnly forgets the count of each item that is not listed', () => {
  const timeouts = createEvaluationTimeouts();

  timeouts.record('a');
  timeouts.record('b');
  timeouts.keepOnly(['a']);

  expect([timeouts.read('a'), timeouts.read('b')]).toStrictEqual([1, 0]);
});
