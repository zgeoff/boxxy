import { expect, test } from 'bun:test';
import type { FlowFault } from '../types.ts';
import { formatFault } from './format-fault.ts';

test.each<[FlowFault, string]>([
  [{ kind: 'threw', message: 'the press broke' }, 'the press broke'],
  [{ kind: 'threw', message: '' }, 'the code threw with no message'],
  [{ kind: 'threw', message: '  ' }, 'the code threw with no message'],
  [
    { kind: 'timed-out', limitMs: 100, request: 'evaluate' },
    'the flow replay passed the 100 ms limit',
  ],
  [{ kind: 'timed-out', limitMs: 100, request: 'route' }, 'the route passed the 100 ms limit'],
  [{ kind: 'timed-out', limitMs: 100, request: 'order' }, 'the placement passed the 100 ms limit'],
  [{ kind: 'timed-out', limitMs: 100, request: 'fire' }, 'the source passed the 100 ms limit'],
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
  [{ kind: 'foreign-await' }, 'the flow waits on a promise that no run, filing or message settles'],
  [
    { kind: 'input-refused', key: 'draft/1', step: 'draft', issues: ['input.brief: Required'] },
    'the input of step draft under draft/1 was refused: input.brief: Required',
  ],
  [
    { kind: 'report-refused', key: 'status/1', report: 'status', issues: ['value.text: Required'] },
    'the report status under status/1 was refused: value.text: Required',
  ],
  [
    { kind: 'fields-refused', issues: ['fields.brief: Required'] },
    "the item's fields were refused: fields.brief: Required",
  ],
  [
    { kind: 'continues-unknown', key: 'draft/2', continues: 'draft/9' },
    'the run draft/2 continues draft/9, an unknown run of its step',
  ],
  [
    { kind: 'cannot-continue', key: 'draft/2', recipe: 'draft-v1' },
    "the run draft/2 continues a session, which recipe draft-v1 can't",
  ],
  [
    { kind: 'retry-without-result', key: 'ship/1' },
    'the hold names ship/1 to retry, a run that holds no result',
  ],
  [
    { kind: 'unknown-item-type', key: 'child/1', filedType: 'memo' },
    'the filing child/1 names the item type memo, which the version lacks',
  ],
  [
    { kind: 'payload-refused', source: 'fix-link', issues: ['linkID: Required', 'checkID: Bad'] },
    'the source fix-link refuses the payload: linkID: Required; checkID: Bad',
  ],
  [
    { kind: 'evaluator-lost', message: 'the evaluator exited with code 1' },
    'the evaluator was lost: the evaluator exited with code 1',
  ],
  [
    { kind: 'stuck', path: ['draft/1', 'review/1'] },
    'every run settled and the flow did nothing more, after draft/1, review/1',
  ],
])('it formats %o as %p', (fault, message) => {
  expect(formatFault(fault)).toBe(message);
});
