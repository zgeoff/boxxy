import { expect, test } from 'bun:test';
import { cancelRun, closeItem, fileItem } from '@boxxy/dispatch';
import { buildMockUsage } from '@boxxy/dispatch/test-utils/build-mock-usage';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { describeThrown } from '@boxxy/engine';
import { definePlugin } from '@boxxy/kit';
import type { HostedAttempt, StartOutcome, WorkerPort } from '@boxxy/model';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createVersions } from '@boxxy/versions';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { buildSourceFiles } from '@boxxy/versions/test-utils/build-source-files';
import { createInProcessHost } from '@boxxy/versions/test-utils/create-in-process-host';
import { createBackgroundWork } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { createDrafts } from '../drafts/create-drafts.ts';
import { makeExpiryPass } from '../drafts/make-expiry-pass.ts';
import { buildHostedWorkers } from '../plugins/build-hosted-workers.ts';
import { createLiveVersion } from '../versions/create-live-version.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';
import { createAwaitingFeed } from '../watch/create-awaiting-feed.ts';
import { createDispatcher } from './create-dispatcher.ts';
import type { DispatcherDependencies } from './create-dispatcher.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const clock = createFakeClock({ startMs: 1000 });
  const drafts = createDrafts();
  const live = createLiveVersion();
  const logs: string[] = [];

  const awaiting = await createAwaitingFeed(store);

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }],
  });

  const versionsInput = {
    bundler: buildSourceBundler(),
    host: createInProcessHost(),
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: ['notify'],
      events: [],
    },
    judges: [],
    acceptsDrafts: true,
    writeLive: () => Promise.resolve(),
  };

  const versions = createVersions(versionsInput);

  const background = createBackgroundWork({
    onError: (error, label) => {
      logs.push(`${label} failed: ${describeThrown(error)}`);
    },
  });

  // a dispatcher over the same store, with the worker as the `writing` plug-in's `writer`
  const startDispatcher = (
    writer: WorkerPort,
    serverVersions: DispatcherDependencies['versions'],
    serverLive: LiveVersion,
  ) =>
    createDispatcher({
      store,
      versions: serverVersions,
      live: serverLive,
      workers: buildHostedWorkers(
        [{ plugin: definePlugin({ name: 'writing' }), hosts: { writer }, functions: {} }],
        writer,
      ),
      clock,
      awaiting,
      background,
      log: (line) => {
        logs.push(line);
      },
    });

  const dispatcher = startDispatcher(worker, versions, live);

  const putLive = async (deployment = buildNoteDeployment()) => {
    const put = await versions.put({
      commit: '4be1c0de',
      files: buildSourceFiles({
        'deployment.js': deployment,
        'prompts/draft.md': 'Draft the note.',
      }),
    });

    invariant(put.ok, 'the put was refused');

    live.set(put.value);

    return put.value;
  };

  const fileNote = (key: string, liveHash: string) =>
    fileItem({
      store,
      evaluator: versions,
      item: { key, type: 'note', title: 'A note', body: null, fields: { brief: 'hi' } },
      version: { kind: 'live' },
      live: liveHash,
      filedBy: { by: 'person', who: 'owner' },
      try: null,
      now: clock.now(),
    });

  // an attempt the live version's worker started, and its version
  const startOpenAttempt = async () => {
    const version = await putLive();

    const started = createScriptedWorker({
      starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
      readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }],
    });

    await fileNote('note-1', version.hash);
    await startDispatcher(started, versions, live).runPass();

    const open = await store.withTransaction((transaction) => transaction.readOpenAttempts());

    const [attempt] = open;

    invariant(attempt, 'the pass opened no attempt');

    return { version, attempt };
  };

  // an attempt whose start has given no answer by its deadline, with the answer to give it, and the
  // worker's stops and forgets, each as `<call> <session>`
  const startUnansweredAttempt = async (stops: readonly (Error | 'stopped')[]) => {
    const version = await putLive();

    const answer = Promise.withResolvers<StartOutcome>();
    const answers = [...stops];
    const calls: string[] = [];

    const unanswered = startDispatcher(
      {
        start: () => answer.promise,
        read: () => Promise.resolve({ kind: 'gone' }),
        stop: (attempt) => {
          calls.push(`stop ${attempt.session}`);

          const next = answers.shift() ?? 'stopped';

          return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
        },
        forget: (attempt) => {
          calls.push(`forget ${attempt.session}`);

          return Promise.resolve('forgotten');
        },
      },
      versions,
      live,
    );

    let passed = false;

    await fileNote('note-1', version.hash);

    const passing = (async () => {
      await unanswered.runPass();

      passed = true;
    })();

    await runClockUntil(clock, () => passed, { maxMs: 120_000 });
    await passing;

    const [attempt] = await store.withTransaction((transaction) => transaction.readOpenAttempts());

    invariant(attempt, 'the pass opened no attempt');

    return { version, attempt, answer, calls, dispatcher: unanswered };
  };

  return {
    store,
    clock,
    background,
    drafts,
    worker,
    versions,
    live,
    logs,
    runPass: dispatcher.runPass,
    createWatch: (signal: AbortSignal) => awaiting.createWatch(signal),
    runExpiryPass: makeExpiryPass({ store, drafts, clock }),
    startDispatcher: (writer: WorkerPort, serverVersions = versions) =>
      startDispatcher(writer, serverVersions, live),

    // a dispatcher of a server whose plug-ins host no worker
    startUnhostedDispatcher: () =>
      createDispatcher({
        store,
        versions,
        live,
        workers: { findWorker: () => null },
        clock,
        awaiting,
        background,
        log: (line) => {
          logs.push(line);
        },
      }),

    // a dispatcher of a server that started again over the same store, with no version live
    restartDispatcher: (writer: WorkerPort) =>
      startDispatcher(writer, createVersions(versionsInput), createLiveVersion()),

    // a dispatcher of a server that started again over the same store, with another version live
    // and nothing else loaded
    restartOnAnotherVersion: async (writer: WorkerPort) => {
      const restartedVersions = createVersions({ ...versionsInput, host: createInProcessHost() });
      const restartedLive = createLiveVersion();

      const put = await restartedVersions.put({
        commit: '9a7f3e21',
        files: buildSourceFiles({
          'deployment.js': buildNoteDeployment(),
          'prompts/draft.md': 'Draft the note in one line.',
        }),
      });

      invariant(put.ok, 'the put was refused');

      restartedLive.set(put.value);

      return {
        hash: put.value.hash,
        dispatcher: startDispatcher(writer, restartedVersions, restartedLive),
      };
    },

    cancelRun: (item: string, key: string, liveHash: string) =>
      cancelRun({ store, item, key, live: liveHash, now: clock.now() }),

    seed: { openAttempt: startOpenAttempt, unansweredAttempt: startUnansweredAttempt },

    readAttemptState: async (attemptId: string) => {
      const attempt = await store.withTransaction((transaction) =>
        transaction.readAttempt(attemptId),
      );

      return attempt?.state;
    },

    readSeats: async () => {
      const counts = await store.withTransaction((transaction) => transaction.readSeatCounts());

      return Object.fromEntries(counts);
    },

    readStaleItems: () => store.withTransaction((transaction) => transaction.readStaleItems()),

    putLive,

    fileNote,

    closeItem: (key: string, liveHash: string) =>
      closeItem({ store, key, reason: 'no longer wanted', live: liveHash, now: clock.now() }),

    readEvaluation: (item: string) =>
      store.withTransaction((transaction) => transaction.readEvaluation(item)),

    readOpenAttempts: () => store.withTransaction((transaction) => transaction.readOpenAttempts()),

    readForgettable: () => store.withTransaction((transaction) => transaction.readForgettable()),
  };
}

test("it keeps a try item held once its draft expires, through its attempt's cancel and settle", async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const draft = ctx.drafts.put('owner', version.hash, ctx.clock.now());

  invariant(draft, 'the put found the server full');

  await fileItem({
    store: ctx.store,
    evaluator: ctx.versions,
    item: { key: 'try/t_1', type: 'note', title: 'A note', body: null, fields: { brief: 'hi' } },
    version: { kind: 'pinned', version: version.hash },
    live: version.hash,
    filedBy: { by: 'person', who: 'owner' },
    try: 't_1',
    now: ctx.clock.now(),
  });

  ctx.drafts.addTry(draft, 't_1');

  await ctx.runPass();

  ctx.clock.advance(86_400_000);

  await ctx.runExpiryPass();
  await ctx.runPass();
  await ctx.runPass();

  const evaluation = await ctx.readEvaluation('try/t_1');
  const attempts = await ctx.readOpenAttempts();

  expect({
    verdict: evaluation?.verdict,
    open: attempts,
    calls: ctx.worker.calls.map((call) => call.split(' ')[0]),
  }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'draft expired', key: null },
    open: [],
    calls: ['start', 'read', 'stop'],
  });
});

test('it hands an open watch the item that its pass leaves awaiting a message', async () => {
  const ctx = await setupTest();

  const version = await ctx.putLive(
    buildNoteDeployment({
      run: "async (item, steps, tools) => { await tools.messages.next('nudge'); return kit.end('done'); }",
    }),
  );

  const watch = ctx.createWatch(new AbortController().signal);

  await ctx.fileNote('note-1', version.hash);
  await ctx.runPass();

  const first = await watch.next();

  expect(first).toStrictEqual({
    done: false,
    value: { kind: 'waiting', item: 'note-1', message: 'nudge', report: null },
  });
});

test('it hands an open watch the stop once a closed item no longer awaits its message', async () => {
  const ctx = await setupTest();

  const version = await ctx.putLive(
    buildNoteDeployment({
      run: "async (item, steps, tools) => { await tools.messages.next('nudge'); return kit.end('done'); }",
    }),
  );

  await ctx.fileNote('note-1', version.hash);
  await ctx.runPass();

  const watch = ctx.createWatch(new AbortController().signal);

  await watch.next();
  await ctx.closeItem('note-1', version.hash);
  await ctx.runPass();

  const stopped = await watch.next();

  expect(stopped).toStrictEqual({
    done: false,
    value: { kind: 'stopped', item: 'note-1', message: 'nudge' },
  });
});

test('it forgets the attempt of a closed item once its cancel settles it', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  await ctx.fileNote('note-1', version.hash);
  await ctx.runPass();
  await ctx.closeItem('note-1', version.hash);
  await ctx.runPass();

  const attemptId = ctx.worker.requests[0]?.attemptId;

  expect(ctx.worker.calls).toStrictEqual([
    `start ${attemptId}`,
    `read ${attemptId}`,
    `stop ${attemptId}`,
    `forget ${attemptId}`,
  ]);
});

test('it forgets no attempt of an item that is still open, even once the attempt settles', async () => {
  const ctx = await setupTest();

  const version = await ctx.putLive(
    buildNoteDeployment({
      run: "async (item, steps) => { await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.hold('read the draft'); }",
    }),
  );

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();

  const evaluation = await ctx.readEvaluation('note-1');

  expect({
    verdict: evaluation?.verdict,
    calls: worker.calls.map((call) => call.split(' ')[0]),
  }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'read the draft', key: null },
    calls: ['start', 'read'],
  });
});

test('it carries a session through refused starts, which it forgets once replaced, and forgets the session once the item ends', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive(buildNoteDeployment({ canContinue: true }));

  const worker = createScriptedWorker({
    starts: [
      { kind: 'started', session: 'ses_1', recorded: {} },
      { kind: 'refused', cause: 'not-now', reason: 'the host is down' },
      { kind: 'refused', cause: 'not-now', reason: 'the host is down' },
      { kind: 'started', session: 'ses_1', recorded: {} },
    ],
    readings: [
      { kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() },
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();

  ctx.clock.advance(900_000);

  await dispatcher.runPass();

  ctx.clock.advance(900_000);

  await dispatcher.runPass();

  ctx.clock.advance(900_000);

  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();

  const [first, second, third, fourth] = worker.requests.map((request) => request.attemptId);

  invariant(first !== undefined, 'the dispatcher started no attempt');

  expect({
    continues: worker.requests.map((request) => request.continues),
    calls: worker.calls,
  }).toStrictEqual({
    continues: [
      null,
      { attemptId: first, session: 'ses_1' },
      { attemptId: first, session: 'ses_1' },
      { attemptId: first, session: 'ses_1' },
    ],
    calls: [
      `start ${first}`,
      `read ${first}`,
      `start ${second}`,
      `start ${third}`,
      `forget ${second}`,
      `start ${fourth}`,
      `forget ${third}`,
      `read ${fourth}`,
      `forget ${first}`,
      `forget ${fourth}`,
    ],
  });
});

test('it calls the worker no more once it forgot the attempts of an ended item', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();

  expect(worker.calls.map((call) => call.split(' ')[0])).toStrictEqual(['start', 'read', 'forget']);
});

test('it logs a failed forget once, and forgets the attempt on a later pass', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }],
    forgets: [new Error('the host is down'), new Error('the host is down')],
  });

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await ctx.closeItem('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();
  await dispatcher.runPass();

  const attemptId = worker.requests[0]?.attemptId;

  const forgettable = await ctx.readForgettable();

  expect({
    forgets: worker.calls.filter((call) => call.startsWith('forget')),
    logs: ctx.logs,
    forgettable,
  }).toStrictEqual({
    forgets: [`forget ${attemptId}`, `forget ${attemptId}`, `forget ${attemptId}`],
    logs: [`the forget of the attempt ${attemptId} of note-1 failed: the host is down`],
    forgettable: [],
  });
});

test("it counts a field's default against a limit on that field", async () => {
  const ctx = await setupTest();

  const version = await ctx.putLive(
    buildNoteDeployment()
      .replace(
        'schema: z.object({ brief: z.string() }),',
        "schema: z.object({ brief: z.string(), repo: z.string().default('core') }),",
      )
      .replace(
        "{ name: 'drafts', max: 2, counts: { worker: writer } }",
        "{ name: 'core', max: 1, counts: { type: note, item: { repo: 'core' } } }",
      ),
  );

  await ctx.fileNote('note-1', version.hash);
  await ctx.fileNote('note-2', version.hash);
  await ctx.runPass();

  const open = await ctx.readOpenAttempts();
  const seats = await ctx.readSeats();

  expect({ open: open.length, seats }).toStrictEqual({ open: 1, seats: { core: 1 } });
});

test("it places a run in a pool that takes, and orders by, a field's default", async () => {
  const ctx = await setupTest();

  const version = await ctx.putLive(
    buildNoteDeployment()
      .replace(
        'schema: z.object({ brief: z.string() }),',
        "schema: z.object({ brief: z.string(), repo: z.string().default('core') }),",
      )
      .replace(
        'takes: { step: draft }, order: (run) => [run.wantedAt]',
        "takes: { type: note, item: { repo: 'core' } }, order: (run) => [run.item.repo.length]",
      ),
  );

  await ctx.fileNote('note-1', version.hash);
  await ctx.runPass();

  const open = await ctx.readOpenAttempts();

  expect(open.map((attempt) => attempt.item)).toStrictEqual(['note-1']);
});

test('it logs a forget that never answers, and goes on with the next pass without calling it again', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
    forgets: ['never'],
  });

  const dispatcher = ctx.startDispatcher(worker);
  let passes = 0;

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();

  const forgetting = (async () => {
    await dispatcher.runPass();
    await dispatcher.runPass();

    passes += 2;
  })();

  await runClockUntil(ctx.clock, () => passes === 2, { maxMs: 120_000 });
  await forgetting;

  const attemptId = worker.requests[0]?.attemptId;

  expect({
    forgets: worker.calls.filter((call) => call.startsWith('forget')),
    logs: ctx.logs,
  }).toStrictEqual({
    forgets: [`forget ${attemptId}`],
    logs: [
      `the forget of the attempt ${attemptId} of note-1 failed: the worker gave no answer within 60 s`,
    ],
  });
});

test('it marks an attempt forgotten when its forget answers after the deadline, and calls it no more', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const scripted = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const late = Promise.withResolvers<'forgotten'>();
  let forgets = 0;

  const worker: WorkerPort = {
    ...scripted,
    forget: () => {
      forgets += 1;

      return late.promise;
    },
  };

  const dispatcher = ctx.startDispatcher(worker);
  let passed = false;

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();

  const forgetting = (async () => {
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await forgetting;

  late.resolve('forgotten');

  await waitFor(async () => {
    const forgettable = await ctx.readForgettable();

    expect(forgettable).toStrictEqual([]);
  });

  await dispatcher.runPass();

  expect(forgets).toBe(1);
});

test('it leaves a forget past its deadline unfinished with the owner a shutdown waits on', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const dispatcher = ctx.startDispatcher({ ...worker, forget: () => new Promise(() => {}) });
  let passed = false;

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();

  const forgetting = (async () => {
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await forgetting;

  const stopped = await ctx.background.stop(0);

  expect(stopped).toStrictEqual({
    unfinished: [`marking the late forget of the attempt ${worker.requests[0]?.attemptId}`],
  });
});

test('it forgets, after a restart with no version live, an item that ended before the restart', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'A draft' }, usage: buildMockUsage() },
    ],
  });

  const restarted = createScriptedWorker({ starts: [], readings: [] });
  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();
  await ctx.closeItem('note-1', version.hash);
  await ctx.restartDispatcher(restarted).runPass();

  const attemptId = worker.requests[0]?.attemptId;

  expect(restarted.calls).toStrictEqual([`forget ${attemptId}`]);
});

test('it returns an open attempt whose version the server lost, with its seats freed and its worker asked to stop', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({ starts: [], readings: [] });

  const next = await ctx.restartOnAnotherVersion(restarted);
  const seatsBefore = await ctx.readSeats();

  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();
  const stale = await ctx.readStaleItems();

  expect({
    seatsBefore,
    state,
    seats,
    stale,
    calls: restarted.calls,
    logs: ctx.logs,
  }).toStrictEqual({
    seatsBefore: { drafts: 1 },
    state: 'returned',
    seats: {},
    stale: ['note-1'],
    calls: [`stop ${open.attempt.attemptId}`],
    logs: [
      `the attempt ${open.attempt.attemptId} of note-1 ended as returned: the server no longer has the version ${open.version.hash} that it started on`,
    ],
  });
});

test('it wants the run of a returned attempt again, and claims it on the live version', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_2', recorded: {} }],
    readings: [],
  });

  const next = await ctx.restartOnAnotherVersion(restarted);

  await next.dispatcher.runPass();
  await next.dispatcher.runPass();

  const claimed = await ctx.readOpenAttempts();
  const returned = await ctx.readAttemptState(open.attempt.attemptId);

  expect({
    claimed: claimed.map((each) => ({ version: each.version, number: each.attempt })),
    returned,
  }).toStrictEqual({ claimed: [{ version: next.hash, number: 2 }], returned: 'returned' });
});

test('it keeps an attempt whose version the server lost open, with its seats held, and logs the failure when its worker stop throws', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({
    starts: [],
    readings: [],
    stops: [new Error('the host is down')],
  });

  const next = await ctx.restartOnAnotherVersion(restarted);

  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats, logs: ctx.logs }).toStrictEqual({
    state: 'running',
    seats: { drafts: 1 },
    logs: [`the stop of the attempt ${open.attempt.attemptId} of note-1 failed: the host is down`],
  });
});

test('it returns an attempt whose version the server lost on the pass after a failed stop, once its worker stops it', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({
    starts: [],
    readings: [],
    stops: [new Error('the host is down'), 'stopped'],
  });

  const next = await ctx.restartOnAnotherVersion(restarted);

  await next.dispatcher.runPass();
  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats, calls: restarted.calls }).toStrictEqual({
    state: 'returned',
    seats: {},
    calls: [`stop ${open.attempt.attemptId}`, `stop ${open.attempt.attemptId}`],
  });
});

test('it logs a stop that keeps failing with the same error once', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({
    starts: [],
    readings: [],
    stops: [new Error('the host is down'), new Error('the host is down')],
  });

  const next = await ctx.restartOnAnotherVersion(restarted);

  await next.dispatcher.runPass();
  await next.dispatcher.runPass();

  expect(ctx.logs).toStrictEqual([
    `the stop of the attempt ${open.attempt.attemptId} of note-1 failed: the host is down`,
  ]);
});

test('it keeps the attempt open and leaves no deadline timer behind when its worker stop throws at once', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = {
    ...createScriptedWorker({ starts: [], readings: [] }),
    stop: (): never => {
      throw new Error('the host is down');
    },
  };

  const next = await ctx.restartOnAnotherVersion(restarted);

  const timersBefore = ctx.clock.countPending();

  await next.dispatcher.runPass();

  expect({
    state: await ctx.readAttemptState(open.attempt.attemptId),
    timersLeft: ctx.clock.countPending() - timersBefore,
  }).toStrictEqual({ state: 'running', timersLeft: 0 });
});

test('it keeps the attempt open once the deadline passes on a worker stop that never answers, and asks no second stop while the first is unanswered', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({ starts: [], readings: [], stops: ['never'] });

  const next = await ctx.restartOnAnotherVersion(restarted);

  let passed = false;

  const passing = (async () => {
    await next.dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats, calls: restarted.calls, logs: ctx.logs }).toStrictEqual({
    state: 'running',
    seats: { drafts: 1 },
    calls: [`stop ${open.attempt.attemptId}`],
    logs: [
      `the stop of the attempt ${open.attempt.attemptId} of note-1 failed: the worker gave no answer within 60 s`,
    ],
  });
});

test('it returns an attempt whose version the server lost on the pass after its stop answers late', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const answer = Promise.withResolvers<'stopped'>();
  const stops: string[] = [];

  const restarted = {
    ...createScriptedWorker({ starts: [], readings: [] }),
    stop: (attempt: HostedAttempt) => {
      stops.push(attempt.attemptId);

      return answer.promise;
    },
  };

  const next = await ctx.restartOnAnotherVersion(restarted);

  let passed = false;

  const passing = (async () => {
    await next.dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  answer.resolve('stopped');

  await answer.promise;

  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats, stops }).toStrictEqual({
    state: 'returned',
    seats: {},
    stops: [open.attempt.attemptId],
  });
});

test('it leaves an attempt whose version the server lost where it is while no version is live', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({ starts: [], readings: [] });

  await ctx.restartDispatcher(restarted).runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats, calls: restarted.calls, logs: ctx.logs }).toStrictEqual({
    state: 'running',
    seats: { drafts: 1 },
    calls: [],
    logs: [],
  });
});

test('it settles as cancelled an attempt whose version the server lost once a cancel committed', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const restarted = createScriptedWorker({ starts: [], readings: [] });

  const next = await ctx.restartOnAnotherVersion(restarted);

  await ctx.cancelRun('note-1', open.attempt.key, open.version.hash);
  await next.dispatcher.runPass();

  const state = await ctx.readAttemptState(open.attempt.attemptId);
  const seats = await ctx.readSeats();

  expect({ state, seats }).toStrictEqual({ state: 'cancelled', seats: {} });
});

test('it starts the next item, and reads the start as unknown, once a worker start passes its deadline', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const starts: string[] = [];

  const worker: WorkerPort = {
    ...createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }),
    start: (request) => {
      starts.push(request.context.item);

      return request.context.item === 'note-1'
        ? new Promise(() => {})
        : Promise.resolve({ kind: 'started', session: 'ses_2', recorded: {} });
    },
  };

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);

  ctx.clock.advance(1);

  await ctx.fileNote('note-2', version.hash);

  let passed = false;

  const passing = (async () => {
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  const open = await ctx.readOpenAttempts();

  const stuck = open.find((attempt) => attempt.item === 'note-1');

  expect({
    starts: starts.toSorted(),
    states: open.map((attempt) => `${attempt.item} ${attempt.state}`).toSorted(),
    logs: ctx.logs,
  }).toStrictEqual({
    starts: ['note-1', 'note-2'],
    states: ['note-1 reconciling', 'note-2 running'],
    logs: [
      `the start of the attempt ${stuck?.attemptId} has given no answer yet; dispatch goes on without it`,
    ],
  });
});

test('it ends a cancelled attempt whose start never answers, and sends no second start', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  let starts = 0;

  const worker: WorkerPort = {
    ...createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }, { kind: 'gone' }] }),
    start: () => {
      starts += 1;

      return new Promise(() => {});
    },
  };

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);

  let passed = false;

  const passing = (async () => {
    await dispatcher.runPass();
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  const [attempt] = await ctx.readOpenAttempts();

  invariant(attempt, 'the attempt ended before its cancel');

  await ctx.cancelRun('note-1', 'draft/1', version.hash);
  await dispatcher.runPass();

  const state = await ctx.readAttemptState(attempt.attemptId);

  expect({ state, starts }).toStrictEqual({ state: 'cancelled', starts: 1 });
});

test('it reads the next attempt once a worker read passes its deadline, and logs the read once', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const reads: string[] = [];

  const worker: WorkerPort = {
    ...createScriptedWorker({
      starts: [
        { kind: 'started', session: 'ses_1', recorded: {} },
        { kind: 'started', session: 'ses_2', recorded: {} },
      ],
      readings: [],
    }),
    read: (attempt) => {
      reads.push(String(attempt.session));

      return attempt.session === 'ses_1'
        ? new Promise(() => {})
        : Promise.resolve({ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() });
    },
  };

  const dispatcher = ctx.startDispatcher(worker);

  await ctx.fileNote('note-1', version.hash);

  ctx.clock.advance(1);

  await ctx.fileNote('note-2', version.hash);
  await dispatcher.runPass();

  let passed = false;

  const passing = (async () => {
    await dispatcher.runPass();
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  const open = await ctx.readOpenAttempts();

  const stuck = open.find((attempt) => attempt.session === 'ses_1');

  expect({ reads, logs: ctx.logs }).toStrictEqual({
    reads: ['ses_1', 'ses_2', 'ses_2'],
    logs: [
      `the tick of the attempt ${stuck?.attemptId} failed: the worker gave no answer within 60 s`,
    ],
  });
});

test.each([
  { gives: 'ends with', run: "return kit.end('done', 10n);" },
  {
    gives: 'reports',
    run: "tools.reports.status.send('status/1', { text: 'going', rows: 10n }); return kit.hold('wait');",
  },
])(
  'it holds an item whose flow $gives a value the store cannot save, and starts the next item',
  async (row) => {
    const ctx = await setupTest();

    const version = await ctx.putLive(
      buildNoteDeployment({
        reports: true,
        run: `async (item, steps, tools) => { if (item.key === 'note-1') { ${row.run} } await steps.draft.start('draft/1', { brief: item.fields.brief }); }`,
      }).replace(
        'status: z.object({ text: z.string() })',
        'status: z.looseObject({ text: z.string() })',
      ),
    );

    await ctx.fileNote('note-1', version.hash);

    ctx.clock.advance(1);

    await ctx.fileNote('note-2', version.hash);
    await ctx.runPass();

    const evaluation = await ctx.readEvaluation('note-1');

    const faults = await ctx.store.withTransaction((transaction) =>
      transaction.readFaults('note-1'),
    );

    const open = await ctx.readOpenAttempts();

    expect({
      verdict: evaluation?.verdict,
      faults,
      open: open.map((attempt) => attempt.item),
      logs: ctx.logs,
    }).toStrictEqual({
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      faults: [
        {
          kind: 'threw',
          message: expect.stringMatching(/^the deployment gave a value that can't be saved: /u),
        },
      ],
      open: ['note-2'],
      logs: [],
    });
  },
);

test('it logs an item whose refresh throws once, by its key, and starts the next item', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const dispatcher = ctx.startDispatcher(ctx.worker, {
    ...ctx.versions,
    evaluate: (request) =>
      request.item.key === 'note-1'
        ? Promise.reject(new Error('the evaluator is out of reach'))
        : ctx.versions.evaluate(request),
  });

  await ctx.fileNote('note-1', version.hash);

  ctx.clock.advance(1);

  await ctx.fileNote('note-2', version.hash);
  await dispatcher.runPass();
  await dispatcher.runPass();

  const open = await ctx.readOpenAttempts();

  expect({ open: open.map((attempt) => attempt.item), logs: ctx.logs }).toStrictEqual({
    open: ['note-2'],
    logs: ['the refresh of the item note-1 failed: the evaluator is out of reach'],
  });
});

test('it holds each item whose queued run names a worker no plug-in hosts', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  await ctx.fileNote('note-1', version.hash);
  await ctx.fileNote('note-2', version.hash);

  const refusal = {
    kind: 'refused',
    cause: 'not-now',
    reason: 'the host is down',
  } as const;

  // the worker's host is down, so the runs go back to the queue and the pool backs off
  const down = createScriptedWorker({ starts: [refusal, refusal], readings: [] });

  await ctx.startDispatcher(down).runPass();
  await ctx.startDispatcher(down).runPass();

  ctx.clock.advance(3_600_000);

  const upgraded = ctx.startUnhostedDispatcher();

  await upgraded.runPass();

  const first = await ctx.readEvaluation('note-1');
  const second = await ctx.readEvaluation('note-2');

  const verdict = {
    kind: 'hold',
    reason: 'no plug-in hosts the worker writer',
    key: null,
  } as const;

  expect({ verdicts: [first?.verdict, second?.verdict], logs: ctx.logs }).toStrictEqual({
    verdicts: [verdict, verdict],
    logs: [],
  });
});

test('it holds an item whose worker no plug-in hosts while its limit has no free seat', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const worker = createScriptedWorker({
    starts: [
      { kind: 'started', session: 'ses_1', recorded: {} },
      { kind: 'started', session: 'ses_2', recorded: {} },
    ],
    readings: [],
  });

  await ctx.fileNote('note-1', version.hash);
  await ctx.fileNote('note-2', version.hash);
  await ctx.startDispatcher(worker).runPass();
  await ctx.fileNote('note-3', version.hash);
  await ctx.startUnhostedDispatcher().runPass();

  const evaluation = await ctx.readEvaluation('note-3');
  const seats = await ctx.readSeats();

  expect({ verdict: evaluation?.verdict, seats }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'no plug-in hosts the worker writer', key: null },
    seats: { drafts: 2 },
  });
});

test('it takes a start that answers after its deadline, and sends no second start', async () => {
  const ctx = await setupTest();
  const version = await ctx.putLive();

  const answer = Promise.withResolvers<StartOutcome>();
  let starts = 0;

  const dispatcher = ctx.startDispatcher({
    ...createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }),
    start: () => {
      starts += 1;

      return answer.promise;
    },
  });

  await ctx.fileNote('note-1', version.hash);

  let passed = false;

  const passing = (async () => {
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  answer.resolve({ kind: 'started', session: 'ses_1', recorded: {} });

  await answer.promise;

  await dispatcher.runPass();

  const [attempt] = await ctx.readOpenAttempts();

  expect({ starts, state: attempt?.state, session: attempt?.session }).toStrictEqual({
    starts: 1,
    state: 'running',
    session: 'ses_1',
  });
});

test('it stops a cancelled attempt whose reads never answer', async () => {
  const ctx = await setupTest();
  const open = await ctx.seed.openAttempt();

  const dispatcher = ctx.startDispatcher({
    ...createScriptedWorker({ starts: [], readings: [] }),
    read: () => new Promise(() => {}),
  });

  await ctx.cancelRun('note-1', 'draft/1', open.version.hash);

  let passed = false;

  const passing = (async () => {
    await dispatcher.runPass();

    passed = true;
  })();

  await runClockUntil(ctx.clock, () => passed, { maxMs: 120_000 });
  await passing;

  const state = await ctx.readAttemptState(open.attempt.attemptId);

  expect(state).toBe('cancelled');
});

test('it stops the session of a start that answers once its cancelled attempt has ended, and only once', async () => {
  const ctx = await setupTest();
  const late = await ctx.seed.unansweredAttempt([]);

  await ctx.cancelRun('note-1', 'draft/1', late.version.hash);
  await late.dispatcher.runPass();

  late.answer.resolve({ kind: 'started', session: 'ses_1', recorded: {} });

  await late.answer.promise;

  await late.dispatcher.runPass();
  await late.dispatcher.runPass();

  const state = await ctx.readAttemptState(late.attempt.attemptId);

  expect({ state, calls: late.calls }).toStrictEqual({
    state: 'cancelled',
    calls: ['stop null', 'stop ses_1'],
  });
});

test('it stops the session of a start that answers late, just before the pass that ends its cancelled attempt', async () => {
  const ctx = await setupTest();
  const late = await ctx.seed.unansweredAttempt([]);

  await ctx.cancelRun('note-1', 'draft/1', late.version.hash);

  late.answer.resolve({ kind: 'started', session: 'ses_1', recorded: {} });

  await late.answer.promise;

  await late.dispatcher.runPass();

  const state = await ctx.readAttemptState(late.attempt.attemptId);

  expect({ state, calls: late.calls }).toStrictEqual({
    state: 'cancelled',
    calls: ['stop null', 'stop ses_1'],
  });
});

test('it stops and forgets the session of a start that answers once its closed item is forgotten', async () => {
  const ctx = await setupTest();
  const late = await ctx.seed.unansweredAttempt([]);

  await ctx.closeItem('note-1', late.version.hash);
  await late.dispatcher.runPass();

  late.answer.resolve({ kind: 'started', session: 'ses_1', recorded: {} });

  await late.answer.promise;

  await late.dispatcher.runPass();

  expect(late.calls).toStrictEqual(['stop null', 'forget null', 'stop ses_1', 'forget ses_1']);
});

test('it logs a failed stop of a late start once, and stops the session on a later pass', async () => {
  const ctx = await setupTest();

  const down = new Error('the host is down');

  const late = await ctx.seed.unansweredAttempt(['stopped', down, down]);

  await ctx.cancelRun('note-1', 'draft/1', late.version.hash);
  await late.dispatcher.runPass();

  late.answer.resolve({ kind: 'started', session: 'ses_1', recorded: {} });

  await late.answer.promise;

  await late.dispatcher.runPass();
  await late.dispatcher.runPass();
  await late.dispatcher.runPass();
  await late.dispatcher.runPass();

  const id = late.attempt.attemptId;

  expect({ calls: late.calls, logs: ctx.logs }).toStrictEqual({
    calls: ['stop null', 'stop ses_1', 'stop ses_1', 'stop ses_1'],
    logs: [
      `the start of the attempt ${id} has given no answer yet; dispatch goes on without it`,
      `the stop of the attempt ${id} of note-1 failed: the host is down`,
      `the attempt ${id} of note-1 ended before its start answered; dispatch stopped what it started`,
    ],
  });
});

test('it stops nothing for a late start that the worker refused', async () => {
  const ctx = await setupTest();
  const late = await ctx.seed.unansweredAttempt([]);

  await ctx.cancelRun('note-1', 'draft/1', late.version.hash);
  await late.dispatcher.runPass();

  late.answer.resolve({ kind: 'refused', cause: 'not-now', reason: 'the host is full' });

  await late.answer.promise;

  await late.dispatcher.runPass();

  expect(late.calls).toStrictEqual(['stop null']);
});
