import { expect, test } from 'bun:test';
import { formatFault } from './format-fault.ts';
import type { FlowFault } from './types.ts';

test.each<[FlowFault, string]>([
  [{ kind: 'threw', message: 'the press broke' }, 'the press broke'],
  [
    { kind: 'timed-out', limitMs: 100, request: 'evaluate' },
    'the flow replay passed the 100 ms limit',
  ],
  [{ kind: 'timed-out', limitMs: 100, request: 'route' }, 'the route passed the 100 ms limit'],
  [{ kind: 'timed-out', limitMs: 100, request: 'order' }, 'the placement passed the 100 ms limit'],
  [
    { kind: 'timed-out', limitMs: 100, request: null },
    'an evaluator request passed the 100 ms limit',
  ],
  [
    { kind: 'filing-refused', key: 'child/1', issues: ['fields.brief: Required', 'fields.x: Bad'] },
    'the filing child/1 was refused: fields.brief: Required; fields.x: Bad',
  ],
  [
    { kind: 'key-reused', key: 'draft/1', held: 'step draft', asked: 'filing' },
    'the key draft/1 names step draft, and the flow asked it for filing',
  ],
])('it formats %o as %p', (fault, message) => {
  expect(formatFault(fault)).toBe(message);
});
