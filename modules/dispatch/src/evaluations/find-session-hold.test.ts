import { expect, test } from 'bun:test';
import { findSessionHold } from './find-session-hold.ts';

test.each([
  {
    name: 'a run the copy holds only from the past item',
    found: 'a hold',
    sequence: 1,
    going: [],
    expected: {
      kind: 'hold',
      reason: "build/2 continues build/1's session, which the copy can't carry",
      key: null,
    },
  },
  {
    name: 'a run the copy settled itself',
    found: 'nothing',
    sequence: 3,
    going: [],
    expected: null,
  },
  {
    name: 'a run of the copy still going',
    found: 'nothing',
    sequence: 1,
    going: [{ key: 'build/1', effect: { kind: 'step', step: 'build' } }],
    expected: null,
  },
] as const)('it finds $found for a start that continues $name', (row) => {
  const found = findSessionHold({
    copy: { from: 'bx-1', at: 'review/1', through: 2, rerun: null },
    history: [
      {
        kind: 'attempt',
        sequence: row.sequence,
        key: 'build/1',
        step: 'build',
        recipe: 'build-v1',
        version: 'v-hash-1',
        attemptId: 'a-1',
        attempt: 1,
        input: { spec: 'Fix the parser' },
        settled: { kind: 'done', outcome: 'built' },
        value: {},
      },
    ],
    going: row.going,
    intents: [
      {
        kind: 'start',
        key: 'build/2',
        step: 'build',
        recipe: 'build-v1',
        state: 'wanted',
        input: { spec: 'Fix the parser' },
        continues: 'build/1',
        fields: {},
      },
    ],
  });

  expect(found).toStrictEqual(row.expected);
});

test('it finds nothing for a start that continues no run', () => {
  const found = findSessionHold({
    copy: { from: 'bx-1', at: 'review/1', through: 2, rerun: null },
    history: [],
    going: [],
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
    ],
  });

  expect(found).toBeNull();
});

test('it finds nothing for an item that copies no past item', () => {
  const found = findSessionHold({
    copy: null,
    history: [],
    going: [],
    intents: [
      {
        kind: 'start',
        key: 'build/2',
        step: 'build',
        recipe: 'build-v1',
        state: 'wanted',
        input: { spec: 'Fix the parser' },
        continues: 'build/1',
        fields: {},
      },
    ],
  });

  expect(found).toBeNull();
});
