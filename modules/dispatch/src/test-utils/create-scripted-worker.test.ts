import { expect, test } from 'bun:test';
import { buildMockStartRequest } from './build-mock-start-request.ts';
import { createScriptedWorker } from './create-scripted-worker.ts';

test('it answers each call with the script, in order, and records the calls and start requests', async () => {
  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [{ kind: 'gone' }],
  });

  const answers = [
    await worker.start(buildMockStartRequest({ attemptId: 'at_1' })),
    await worker.read({ attemptId: 'at_1', session: 'ses_1' }),
    await worker.stop({ attemptId: 'at_1', session: 'ses_1' }),
    await worker.forget({ attemptId: 'at_1', session: 'ses_1' }),
  ];

  expect({ answers, calls: worker.calls, requests: worker.requests }).toStrictEqual({
    answers: [
      { kind: 'started', session: 'ses_1', recorded: {} },
      { kind: 'gone' },
      'stopped',
      'forgotten',
    ],
    calls: ['start at_1', 'read at_1', 'stop at_1', 'forget at_1'],
    requests: [buildMockStartRequest({ attemptId: 'at_1' })],
  });
});

test('it answers each forget with the script, then forgotten once the script runs out', async () => {
  const worker = createScriptedWorker({
    starts: [],
    readings: [],
    forgets: [new Error('the host is down'), 'absent'],
  });

  const answers = await Promise.allSettled([
    worker.forget({ attemptId: 'at_1', session: 'ses_1' }),
    worker.forget({ attemptId: 'at_1', session: 'ses_1' }),
    worker.forget({ attemptId: 'at_1', session: 'ses_1' }),
  ]);

  expect(answers).toStrictEqual([
    { status: 'rejected', reason: new Error('the host is down') },
    { status: 'fulfilled', value: 'absent' },
    { status: 'fulfilled', value: 'forgotten' },
  ]);
});

test('it leaves a forget the script answers never unanswered, and answers the next', async () => {
  const worker = createScriptedWorker({ starts: [], readings: [], forgets: ['never', 'absent'] });
  const first = worker.forget({ attemptId: 'at_1', session: 'ses_1' });

  const second = await worker.forget({ attemptId: 'at_2', session: 'ses_2' });
  const firstAnswer = await Promise.race([first, Promise.resolve('unanswered')]);

  expect({ firstAnswer, second }).toStrictEqual({ firstAnswer: 'unanswered', second: 'absent' });
});

test('it throws on a read the script has no answer left for', () => {
  const worker = createScriptedWorker({ starts: [], readings: [] });

  expect(() => worker.read({ attemptId: 'at_1', session: null })).toThrow(/no answer left/u);
});

test('it answers each stop with the script, then stopped once the script runs out', async () => {
  const worker = createScriptedWorker({
    starts: [],
    readings: [],
    stops: [new Error('the host is down'), 'absent'],
  });

  const answers = await Promise.allSettled([
    worker.stop({ attemptId: 'at_1', session: 'ses_1' }),
    worker.stop({ attemptId: 'at_1', session: 'ses_1' }),
    worker.stop({ attemptId: 'at_1', session: 'ses_1' }),
  ]);

  expect(answers).toStrictEqual([
    { status: 'rejected', reason: new Error('the host is down') },
    { status: 'fulfilled', value: 'absent' },
    { status: 'fulfilled', value: 'stopped' },
  ]);
});

test('it leaves a stop the script answers never unanswered, and answers the next', async () => {
  const worker = createScriptedWorker({ starts: [], readings: [], stops: ['never', 'absent'] });
  const first = worker.stop({ attemptId: 'at_1', session: 'ses_1' });

  const second = await worker.stop({ attemptId: 'at_2', session: 'ses_2' });
  const firstAnswer = await Promise.race([first, Promise.resolve('unanswered')]);

  expect({ firstAnswer, second }).toStrictEqual({ firstAnswer: 'unanswered', second: 'absent' });
});
