import { expect, test } from 'bun:test';
import { createScriptedSink } from './create-scripted-sink.ts';

test('it answers each batch with the script, then stored, and records the batches', async () => {
  const sink = createScriptedSink('telemetry', [{ kind: 'retry', reason: 'timeout' }]);

  const fact = {
    sequence: 7,
    type: 'run.retried',
    item: 'bx-1',
    at: '2026-12-08T09:30:00.000Z',
    version: 'v-hash-1',
    try: false,
    key: 'build/1',
    by: 'owner',
  } as const;

  const answers = [await sink.send([fact]), await sink.send([fact])];

  expect({ answers, batches: sink.batches }).toStrictEqual({
    answers: [{ kind: 'retry', reason: 'timeout' }, { kind: 'stored' }],
    batches: [[7], [7]],
  });
});
