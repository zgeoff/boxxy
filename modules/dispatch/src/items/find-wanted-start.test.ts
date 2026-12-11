import { expect, test } from 'bun:test';
import { findWantedStart } from './find-wanted-start.ts';

test('it finds the wanted start under the key', () => {
  const start = {
    kind: 'start',
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    state: 'wanted',
    input: { spec: 'Fix the parser' },
    continues: null,
    fields: {},
  } as const;

  const evaluation = {
    intents: [{ ...start, key: 'lint/1' }, start],
    verdict: { kind: 'waiting' },
    reads: [],
    awaits: [],
    faults: [],
  } as const;

  expect(findWantedStart(evaluation, 'build/1')).toStrictEqual(start);
});

test.each([
  { key: 'lint/1', state: 'wanted', faults: [] },
  { key: 'build/1', state: 'used-up', faults: [] },
  { key: 'build/1', state: 'going', faults: [] },
  { key: 'build/1', state: 'wanted', faults: [{ kind: 'threw', message: 'boom' }] },
] as const)('it finds nothing for a $state start under $key with $faults.length faults', (row) => {
  const evaluation = {
    intents: [
      {
        kind: 'start',
        key: row.key,
        step: 'build',
        recipe: 'build-v1',
        state: row.state,
        input: { spec: 'Fix the parser' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: [],
    awaits: [],
    faults: row.faults,
  } as const;

  expect(findWantedStart(evaluation, 'build/1')).toBeNull();
});

test.each([
  {
    name: 'an evaluation that ends the item',
    verdict: { kind: 'end', reason: 'skipped' },
    cancels: [],
  },
  {
    name: 'an evaluation that cancels the key',
    verdict: { kind: 'waiting' },
    cancels: [{ kind: 'cancel', key: 'build/1' }],
  },
] as const)('it finds nothing for a wanted start in $name', (row) => {
  const evaluation = {
    intents: [
      {
        kind: 'start',
        key: 'build/1',
        step: 'build',
        recipe: 'build-v1',
        state: 'wanted',
        input: { spec: 'Fix the parser' },
        continues: null,
        fields: {},
      },
      ...row.cancels,
    ],
    verdict: row.verdict,
    reads: [],
    awaits: [],
    faults: [],
  } as const;

  expect(findWantedStart(evaluation, 'build/1')).toBeNull();
});
