import { expect, onTestFinished, test } from 'bun:test';
import type { EvaluatorRequest } from '@boxxy/engine';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { systemClock } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createSubprocessHost } from './create-subprocess-host.ts';
import type { EvaluatorCommandPaths } from './create-subprocess-host.ts';

function setupTest() {
  const host = createSubprocessHost({ clock: systemClock });

  const startEvaluator = (deployment: string) => {
    const evaluator = host.start({
      bundle: new TextEncoder().encode(deployment),
      installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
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
      run: `async () => kit.hold(kit.hold.constructor('return process.pid === ${process.pid} ? "the server" : "another process"')())`,
    }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect(reply).toStrictEqual({
    kind: 'evaluated',
    evaluation: {
      intents: [],
      verdict: { kind: 'hold', reason: 'another process', key: null },
      reads: [],
      awaits: [],
      faults: [],
      itemFields: null,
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

test('it runs the evaluator after the command prefix, which it hands the runtime and entry paths', async () => {
  const ctx = setupTest();
  const received: EvaluatorCommandPaths[] = [];

  // `env` sets the mark, keeps the environment and the IPC descriptor, then runs the rest of argv.
  const host = createSubprocessHost({
    clock: systemClock,
    commandPrefix: (paths) => {
      received.push(paths);

      return ['/usr/bin/env', 'BOXXY_TEST_MARK=prefixed'];
    },
  });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(
      buildNoteDeployment({
        run: "async () => kit.hold(kit.hold.constructor('return String(process.env.BOXXY_TEST_MARK)')())",
      }),
    ),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect({ reply, received }).toStrictEqual({
    reply: {
      kind: 'evaluated',
      evaluation: {
        intents: [],
        verdict: { kind: 'hold', reason: 'prefixed', key: null },
        reads: [],
        awaits: [],
        faults: [],
        itemFields: null,
      },
    },
    received: [
      { runtime: process.execPath, entry: expect.stringMatching(/\/run-evaluator\.ts$/u) },
    ],
  });
});

test('it fails a request whose command cannot start', async () => {
  const host = createSubprocessHost({
    clock: systemClock,
    commandPrefix: () => ['/tmp/boxxy-test/no-such-command'],
  });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment()),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const reply = await evaluator.request({ kind: 'check', live: null });

  expect(reply).toStrictEqual({
    kind: 'load-failed',
    message: expect.stringMatching(/^the evaluator command did not start: /u),
  });
});

test('it fails a request whose command exits before the evaluator is ready', async () => {
  // `env` runs `false`, which exits with code 1 before the evaluator starts.
  const host = createSubprocessHost({
    clock: systemClock,
    commandPrefix: () => ['/usr/bin/env', 'false'],
  });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment()),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const reply = await evaluator.request({ kind: 'check', live: null });

  expect(reply).toStrictEqual({ kind: 'load-failed', message: 'the evaluator exited with code 1' });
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

test('it fails an evaluator that is not ready within the 2000 ms load limit when the host was given no limits', async () => {
  const clock = createFakeClock();

  // the prefix runs `sleep` in place of the evaluator, so the evaluator never reports ready
  const host = createSubprocessHost({ clock, commandPrefix: () => ['sh', '-c', 'exec sleep 30'] });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment()),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const reply = evaluator.request({ kind: 'check', live: null });

  await waitFor(() => {
    if (clock.countPending() === 0) {
      throw new Error('the host scheduled no load timer yet');
    }
  });

  const dueMs = clock.readNextDueMs();

  clock.advance(2000);

  expect({ dueMs, reply: await reply }).toStrictEqual({
    dueMs: 2000,
    reply: { kind: 'timed-out', limitMs: 2000 },
  });
});

test('it times a request out at the limit the host was given', async () => {
  const clock = createFakeClock();
  const host = createSubprocessHost({ clock, limits: { loadMs: 7000, requestMs: 300 } });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment({ run: 'async () => { for (;;) {} }' })),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const pending = evaluator.request({
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'Hi' } },
      history: [],
      going: [],
      returned: {},
    },
  });

  // the request's timer starts once the evaluator is ready, which takes real time
  await waitFor(() => {
    if (!clock.delays.includes(300)) {
      throw new Error('the host started no request timer yet');
    }
  });

  clock.advance(300);

  expect({ delays: clock.delays, reply: await pending }).toStrictEqual({
    delays: [7000, 300],
    reply: { kind: 'timed-out', limitMs: 300 },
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

test('it fails a request whose reply throws a value with no string form as the channel sends it', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async () => kit.end('drafted', { get text() { throw Object.create(null); } })",
    }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect(reply).toStrictEqual({
    kind: 'load-failed',
    message: 'a thrown value with no string form',
  });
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

test('it names the signal that ended an evaluator', async () => {
  const ctx = setupTest();

  const evaluator = ctx.startEvaluator(
    buildNoteDeployment({
      run: "async () => { kit.hold.constructor('process.kill(process.pid, \"SIGKILL\")')(); return kit.hold('answered'); }",
    }),
  );

  const reply = await evaluator.request(ctx.evaluateRequest);

  expect(reply).toStrictEqual({
    kind: 'load-failed',
    message: 'the evaluator was ended by SIGKILL',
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

test('it runs the file of a source in the evaluator process', async () => {
  const host = createSubprocessHost({ clock: systemClock });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(
      buildNoteDeployment({
        sources: [
          {
            name: 'note-source',
            file: '(fired) => [{ key: "note/" + fired.payload.brief, type: "note", title: "A note", fields: { brief: fired.payload.brief } }]',
          },
        ],
      }),
    ),
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: [],
      events: ['note-reported'],
    },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const reply = await evaluator.request({
    kind: 'fire',
    request: {
      version: 'b3c1',
      source: 'note-source',
      at: '2026-12-19T10:00:00.000Z',
      payload: { brief: 'Hi' },
      live: [],
    },
  });

  expect(reply).toStrictEqual({
    kind: 'fired',
    result: {
      ok: true,
      value: [{ key: 'note/Hi', type: 'note', title: 'A note', fields: { brief: 'Hi' } }],
    },
  });
});

test('it leaves no timer behind for a request the channel cannot send, and answers the next request', async () => {
  const ctx = setupTest();
  const clock = createFakeClock();
  const host = createSubprocessHost({ clock });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment({ sources: [] })),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  const unsendable = evaluator.request({
    kind: 'fire',
    request: {
      version: 'b3c1',
      source: 'note-source',
      at: '2026-12-19T10:00:00.000Z',
      payload: { send: () => 1 },
      live: [],
    },
  });

  await expect(unsendable).rejects.toThrow();

  const pendingAfter = clock.countPending();

  const next = await evaluator.request(ctx.evaluateRequest);

  expect({ pendingAfter, next: next.kind }).toStrictEqual({ pendingAfter: 0, next: 'evaluated' });
});
