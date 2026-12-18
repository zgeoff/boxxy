import { expect, test } from 'bun:test';
import type { FlowFault } from '@boxxy/engine';
import { pickTimeoutMove } from './pick-timeout-move.ts';
import type { TimeoutMove } from './pick-timeout-move.ts';

test.each<[string, readonly FlowFault[], number, TimeoutMove]>([
  ['no fault', [], 0, 'write'],
  ['no fault after 2 timeouts in a row', [], 2, 'write'],
  ['a fault of another kind', [{ kind: 'threw', message: 'the press broke' }], 0, 'write'],
  ['a first timeout', [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }], 0, 'retry'],
  ['a second timeout', [{ kind: 'timed-out', limitMs: 100, request: 'route' }], 1, 'retry'],
  ['a third timeout', [{ kind: 'timed-out', limitMs: 100, request: 'order' }], 2, 'hold'],
  [
    'a timeout past the third, after an edit discarded the hold',
    [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }],
    3,
    'hold',
  ],
])('it picks the move for %s', (_, faults, timeoutsInRow, move) => {
  expect(pickTimeoutMove(faults, timeoutsInRow)).toBe(move);
});
