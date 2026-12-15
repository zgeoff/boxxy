import { expect, test } from 'bun:test';
import { createScriptedWorker } from '../test-utils/create-scripted-worker.ts';
import type { ForgettableAttempt } from '../types.ts';
import { pickForgetWorker } from './pick-forget-worker.ts';

test('it picks the worker that the plug-ins host under the claimed worker and function', () => {
  const writer = createScriptedWorker({ starts: [], readings: [] });

  const attempt: ForgettableAttempt = {
    attemptId: 'at_1',
    item: 'note-1',
    session: 'ses_1',
    worker: 'fn',
    function: 'draft-note',
    failure: null,
  };

  const forgetWorker = pickForgetWorker(attempt, (worker, runs) =>
    worker === 'fn' && runs === 'draft-note' ? writer : null,
  );

  expect(forgetWorker).toStrictEqual({ kind: 'found', port: writer });
});

test.each<{ name: string; worker: string | null; failure: string }>([
  {
    name: 'an attempt the store holds no worker for',
    worker: null,
    failure: 'the store holds no worker for the attempt',
  },
  {
    name: 'a worker no plug-in hosts',
    worker: 'retired',
    failure: 'no plug-in hosts the worker retired',
  },
])('it picks a failure for $name', (row) => {
  const attempt: ForgettableAttempt = {
    attemptId: 'at_1',
    item: 'note-1',
    session: null,
    worker: row.worker,
    function: null,
    failure: null,
  };

  expect(pickForgetWorker(attempt, () => null)).toStrictEqual({
    kind: 'missing',
    failure: row.failure,
  });
});
