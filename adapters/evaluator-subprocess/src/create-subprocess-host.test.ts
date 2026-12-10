import { expect, onTestFinished, test } from 'bun:test';
import type { EvaluatorRequest } from '@boxxy/engine';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { systemClock } from '@zgeoff/std';
import { createSubprocessHost } from './create-subprocess-host.ts';

function setupTest() {
  const host = createSubprocessHost({ clock: systemClock });

  const startEvaluator = (deployment: string) => {
    const evaluator = host.start({
      bundle: new TextEncoder().encode(deployment),
      installed: { workers: ['writer'], functions: [], processes: [], reporters: [] },
    });

    onTestFinished(() => {
      evaluator.stop();
    });

    return evaluator;
  };

  const evaluateRequest: EvaluatorRequest = {
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'Hi' } },
      history: [],
      going: [],
      returned: {},
    },
  };

  return { startEvaluator, evaluateRequest };
}

test('it checks a bundle in the evaluator process', async () => {
  const ctx = setupTest();
  const evaluator = ctx.startEvaluator(buildNoteDeployment());

  const reply = await evaluator.request({ kind: 'check', live: null });

  expect(reply).toMatchObject({
    kind: 'checked',
    manifest: { itemTypes: [{ name: 'note', flow: 'write' }] },
    deploymentFiles: [{ recipe: 'draft-v1', path: 'prompts/draft.md' }],
  });
});

test('it evaluates a flow in a process other than the server, with an empty environment', async () => {
  const ctx = setupTest();

  // The kit's functions come from the evaluator's own realm, so their constructor reaches its
  // `process`, which a flow's own context lacks.
  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async () => kit.hold(kit.hold.constructor('return JSON.stringify([process.pid, process.env.HOME ?? null])')())",
    }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  const anotherProcess: unknown = expect.not.stringMatching(new RegExp(`^\\[${process.pid},`, 'u'));

  expect(reply).toStrictEqual({
    kind: 'evaluated',
    evaluation: {
      intents: [],
      verdict: {
        kind: 'hold',
        reason: anotherProcess,
        key: null,
      },
      reads: [],
      awaits: [],
      faults: [],
    },
  });
});

test('it gives an empty environment to the evaluator', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async () => kit.hold(kit.hold.constructor('return String(process.env.HOME)')())",
    }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect(reply).toMatchObject({
    kind: 'evaluated',
    evaluation: { verdict: { kind: 'hold', reason: 'undefined' } },
  });
});

test('it kills an evaluation that passes the time limit, and answers the next request from a new evaluator', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async (item) => { if (item.fields.brief === 'loop') { for (;;) {} } return kit.hold('answered'); }",
    }),
  );

  const looping = await evaluator.request({
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'loop' } },
      history: [],
      going: [],
      returned: {},
    },
  });

  const next = await evaluator.request(ctx.evaluateRequest);

  expect({ looping, next }).toMatchObject({
    looping: { kind: 'timed-out', limitMs: 100 },
    next: { kind: 'evaluated', evaluation: { verdict: { kind: 'hold', reason: 'answered' } } },
  });
});

test('it keeps answering after a rejection escapes a flow during the drain', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async (item, steps) => { steps.draft.start('draft/1', { brief: 'x' }).then(() => { throw new Error('stray'); }); return kit.hold('started'); }",
    }),
  );

  const request: EvaluatorRequest = {
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'Hi' } },
      history: [
        {
          kind: 'attempt',
          sequence: 1,
          key: 'draft/1',
          step: 'draft',
          recipe: 'draft-v1',
          version: 'b3c1',
          attemptId: 'attempt-1',
          attempt: 1,
          input: { brief: 'x' },
          settled: { kind: 'done', outcome: 'drafted' },
          value: { text: 'Hello.' },
        },
      ],
      going: [],
      returned: {},
    },
  };

  await evaluator.request(request);

  const second = await evaluator.request(request);

  expect(second).toMatchObject({
    kind: 'evaluated',
    evaluation: { verdict: { kind: 'hold', reason: 'started' } },
  });
});

test('it fails a request whose reply holds a value the channel cannot send', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({ run: "async () => kit.end('drafted', () => 'a function')" }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect(reply).toStrictEqual({ kind: 'load-failed', message: expect.any(String) });
});

test('it answers the next request from a new evaluator after one exits', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async (item) => { if (item.fields.brief === 'exit') { kit.hold.constructor('process.exit(3)')(); } return kit.hold('answered'); }",
    }),
  );

  const exited = await evaluator.request({
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'exit' } },
      history: [],
      going: [],
      returned: {},
    },
  });

  const next = await evaluator.request(ctx.evaluateRequest);

  expect({ exited, next }).toMatchObject({
    exited: { kind: 'load-failed', message: 'the evaluator exited with code 3' },
    next: { kind: 'evaluated', evaluation: { verdict: { kind: 'hold', reason: 'answered' } } },
  });
});

test('it fails a request whose evaluator is stopped while it starts', async () => {
  const ctx = setupTest();
  const evaluator = ctx.startEvaluator(buildNoteDeployment());
  const checking = evaluator.request({ kind: 'check', live: null });

  await Promise.resolve();

  evaluator.stop();

  const reply = await checking;

  expect(reply).toStrictEqual({ kind: 'load-failed', message: 'the evaluator was stopped' });
});

test('it starts no evaluator for a request made after a stop', async () => {
  const ctx = setupTest();
  const evaluator = ctx.startEvaluator(buildNoteDeployment());

  evaluator.stop();

  const reply = await evaluator.request({ kind: 'check', live: null });

  expect(reply).toStrictEqual({ kind: 'load-failed', message: 'the evaluator was stopped' });
});
