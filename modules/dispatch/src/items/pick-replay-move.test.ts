import { expect, test } from 'bun:test';
import type { Evaluation } from '@boxxy/engine';
import type { ReplayMove } from './pick-replay-move.ts';
import { pickReplayMove } from './pick-replay-move.ts';

test.each<[string, Pick<Evaluation, 'intents' | 'faults'>, ReplayMove]>([
  [
    'refuses a replay that timed out, with its fault',
    { intents: [], faults: [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }] },
    { kind: 'refuse', fault: { kind: 'timed-out', limitMs: 100, request: 'evaluate' } },
  ],
  [
    'finds no wanted run in a replay that threw',
    { intents: [], faults: [{ kind: 'threw', message: 'the press broke' }] },
    { kind: 'not-wanted' },
  ],
  [
    'finds no wanted run in a replay that starts none under the key',
    { intents: [], faults: [] },
    { kind: 'not-wanted' },
  ],
  [
    'starts a run that continues no other',
    {
      intents: [
        {
          kind: 'start',
          key: 'draft/2',
          step: 'draft',
          recipe: 'draft-v1',
          state: 'wanted',
          input: {},
          continues: null,
          fields: {},
        },
      ],
      faults: [],
    },
    { kind: 'start' },
  ],
  [
    'names the run that the wanted run continues',
    {
      intents: [
        {
          kind: 'start',
          key: 'draft/2',
          step: 'draft',
          recipe: 'draft-v1',
          state: 'wanted',
          input: {},
          continues: 'draft/1',
          fields: {},
        },
      ],
      faults: [],
    },
    { kind: 'continue', continues: 'draft/1' },
  ],
])('it %s', (_case, replayed, move) => {
  const evaluation: Evaluation = {
    ...replayed,
    verdict: { kind: 'waiting' },
    reads: [],
    awaits: [],
  };

  expect(pickReplayMove(evaluation, 'draft/2')).toStrictEqual(move);
});
