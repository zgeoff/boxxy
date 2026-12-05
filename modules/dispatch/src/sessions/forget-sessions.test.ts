import { expect, test } from 'bun:test';
import type { AttemptRow, ClaimStore, ForcedFailure, WorkerKind } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { settleAttempt } from '../closeouts/settle-attempt.ts';
import { createTestDispatch } from '../test-utils/create-test-dispatch.ts';
import { forgetSessions } from './forget-sessions.ts';

async function setupTest() {
  const dispatch = await createTestDispatch();

  return {
    ...dispatch,
    hourMs: 3_600_000,
    getSession: (attempt: AttemptRow) => {
      invariant(attempt.atcSession !== null, 'the attempt ran in a session');

      return attempt.atcSession;
    },

    forget: () =>
      forgetSessions({
        store: dispatch.store,
        worker: dispatch.worker,
        archive: dispatch.archive,
        rules: dispatch.rules(),
        actor: `boxxy:runner:${dispatch.runner}`,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        createCopySignal: () => new AbortController().signal,
      }),
    forgetWith: (worker: WorkerKind) =>
      forgetSessions({
        store: dispatch.store,
        worker,
        archive: dispatch.archive,
        rules: dispatch.rules(),
        actor: `boxxy:runner:${dispatch.runner}`,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        createCopySignal: () => new AbortController().signal,
      }),
    forgetWithin: (worker: WorkerKind, signal: AbortSignal) =>
      forgetSessions({
        store: dispatch.store,
        worker,
        archive: dispatch.archive,
        rules: dispatch.rules(),
        actor: `boxxy:runner:${dispatch.runner}`,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        createCopySignal: () => signal,
      }),
    forgetOn: (store: ClaimStore) =>
      forgetSessions({
        store,
        worker: dispatch.worker,
        archive: dispatch.archive,
        rules: dispatch.rules(),
        actor: `boxxy:runner:${dispatch.runner}`,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        createCopySignal: () => new AbortController().signal,
      }),
    listKept: () => dispatch.store.read((tx) => tx.listKeptSessions()),
    readTranscriptRow: (attempt: AttemptRow) =>
      dispatch.store.read((tx) => tx.readAttemptTranscript(attempt.id)),
    listSessionCalls: () =>
      dispatch.worker.calls
        .filter((call) => ['stop', 'readTranscript', 'forget'].includes(call.method))
        .map((call) => call.method),
    listForgetCalls: () => dispatch.worker.calls.filter((call) => call.method === 'forget'),
    failAttempt: async (attempt: AttemptRow) => {
      await settleAttempt({
        repos: dispatch.repos,
        store: dispatch.store,
        attempt: attempt.id,
        forced: 'stalled',
        sessionStopped: true,
        rules: dispatch.rules(),
        actor: 'boxxy:runner:runner-1',
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      });
    },
    failBuild: async (forced: ForcedFailure) => {
      await dispatch.seedItem({ phase: brandSchemas.phaseName.parse('build') });

      const claim = await dispatch.claim();

      invariant(claim !== null, 'the claim picks the seeded item');

      await settleAttempt({
        repos: dispatch.repos,
        store: dispatch.store,
        attempt: claim.attempt.id,
        forced,
        sessionStopped: true,
        rules: dispatch.rules(),
        actor: 'boxxy:runner:runner-1',
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      });

      return dispatch.readAttempt(claim.attempt.id);
    },
    failReview: async () => {
      await dispatch.seedItem({ phase: brandSchemas.phaseName.parse('review') });

      const claim = await dispatch.claim();

      invariant(claim !== null, 'the claim picks the seeded item');

      await settleAttempt({
        repos: dispatch.repos,
        store: dispatch.store,
        attempt: claim.attempt.id,
        forced: 'stalled',
        sessionStopped: true,
        rules: dispatch.rules(),
        actor: 'boxxy:runner:runner-1',
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      });

      return dispatch.readAttempt(claim.attempt.id);
    },
    strayBuild: async () => {
      await dispatch.seedItem({ phase: brandSchemas.phaseName.parse('build') });

      const claim = await dispatch.claim();

      invariant(claim !== null, 'the claim picks the seeded item');

      await settleAttempt({
        repos: dispatch.repos,
        store: dispatch.store,
        attempt: claim.attempt.id,
        forced: 'stalled',
        sessionStopped: false,
        rules: dispatch.rules(),
        actor: 'boxxy:runner:runner-1',
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      });

      return dispatch.readAttempt(claim.attempt.id);
    },

    // an item closed while its spawn got no answer, so the attempt settled as a stray with no session
    strayWithoutSession: async () => {
      await dispatch.seedItem({});

      dispatch.worker.failNext('start', { kind: 'unknown', reason: 'the spawn did not answer' });

      const claim = await dispatch.claim();

      invariant(claim?.kind === 'start', 'the claim starts the seeded item');

      await dispatch.closeItem(claim.attempt.item, 'Withdrawn.');

      dispatch.clock.advance(10 * 60_000 + 1);

      await dispatch.tick();

      return { attempt: await dispatch.readAttempt(claim.attempt.id), spawn: claim.spawn };
    },
    listStrays: () =>
      dispatch.store.read((tx) =>
        tx.listStrayAttempts(brandSchemas.instant.parse(dispatch.clock.now() - 24 * 3_600_000)),
      ),
  };
}

test('it forgets the session of a succeeded attempt at once and records the forget on the row', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});
  const attempts = await ctx.store.read((tx) => tx.listItemAttempts(rework.first.item));

  const review = attempts.find((attempt) => attempt.phase === 'review');

  invariant(review !== undefined, 'the rework ran a review');

  const report = await ctx.forget();
  const after = await ctx.readAttempt(review.id);

  expect([report.forgotten, after.sessionForgottenAt]).toStrictEqual([
    [ctx.getSession(review)],
    ctx.clock.now(),
  ]);
});

test('it keeps the kept session of the first build while its item is open and recent', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  await ctx.forget();

  const forgotten = ctx.listForgetCalls().map((call) => call.subject);

  const kept = await ctx.listKept();

  expect([forgotten.includes(ctx.getSession(rework.first)), kept.length]).toStrictEqual([false, 1]);
});

test('it forgets a kept session 24 hours after it was kept and clears it from the item', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  await ctx.failAttempt(rework.second);

  ctx.clock.advance(24 * ctx.hourMs);

  const report = await ctx.forget();
  const first = await ctx.readAttempt(rework.first.id);

  expect([
    report.forgotten.includes(ctx.getSession(rework.first)),
    await ctx.listKept(),
    first.sessionForgottenAt,
  ]).toStrictEqual([true, [], ctx.clock.now()]);
});

test('it leaves a kept session 23 hours and 59 minutes after it was kept', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  ctx.clock.advance(23 * ctx.hourMs + 59 * 60_000 - 5000);

  await ctx.forget();

  const forgotten = ctx.listForgetCalls().map((call) => call.subject);

  expect(forgotten).not.toContain(ctx.getSession(rework.first));
});

test('it forgets the kept session of an item that is closed', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  await ctx.failAttempt(rework.second);
  await ctx.closeItem(rework.first.item, 'No longer wanted.');

  const report = await ctx.forget();

  expect([
    report.forgotten.includes(ctx.getSession(rework.first)),
    await ctx.listKept(),
  ]).toStrictEqual([true, []]);
});

test.each(['stalled', 'session-lost', 'timed-out', 'usage-limit'] as const)(
  'it forgets the session of a build failed %s on the next tick',
  async (forced) => {
    const ctx = await setupTest();
    const failed = await ctx.failBuild(forced);

    ctx.clock.advance(5000);

    const report = await ctx.forget();
    const after = await ctx.readAttempt(failed.id);

    expect([report.forgotten, after.sessionForgottenAt]).toStrictEqual([
      [ctx.getSession(failed)],
      ctx.clock.now(),
    ]);
  },
);

test('it forgets the session of a failed review on the next tick', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failReview();

  ctx.clock.advance(5000);

  const report = await ctx.forget();
  const after = await ctx.readAttempt(failed.id);

  expect([failed.phase, report.forgotten, after.sessionForgottenAt]).toStrictEqual([
    brandSchemas.phaseName.parse('review'),
    [ctx.getSession(failed)],
    ctx.clock.now(),
  ]);
});

test('it tries a refused forget again on the next tick and records nothing for the refusal', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  ctx.clock.advance(25 * ctx.hourMs);
  ctx.worker.failNext('forget', { kind: 'refused', cause: 'other', reason: 'host busy' });

  const first = await ctx.forget();
  const afterFirst = await ctx.readAttempt(failed.id);
  const second = await ctx.forget();
  const afterSecond = await ctx.readAttempt(failed.id);

  const received: unknown = [
    first.failed,
    afterFirst.sessionForgottenAt,
    second.forgotten,
    afterSecond.sessionForgottenAt,
  ];

  expect(received).toStrictEqual([
    [ctx.getSession(failed)],
    null,
    [ctx.getSession(failed)],
    ctx.clock.now(),
  ]);
});

test('it forgets a session once', async () => {
  const ctx = await setupTest();

  await ctx.failBuild('stalled');

  ctx.clock.advance(25 * ctx.hourMs);

  await ctx.forget();

  const again = await ctx.forget();

  expect(again).toStrictEqual({ forgotten: [], failed: [], unread: [], unsaved: [] });
});

test('it stops and forgets a stray session whose stop is still unconfirmed after 24 hours', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayBuild();

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const report = await ctx.forget();
  const after = await ctx.readAttempt(stray.id);

  const received: unknown = [
    await ctx.listStrays(),
    report.forgotten,
    after.sessionStoppedAt,
    after.sessionForgottenAt,
  ];

  expect(received).toStrictEqual([[], [ctx.getSession(stray)], ctx.clock.now(), ctx.clock.now()]);
});

test('it leaves a stray session whose stop is unconfirmed until 24 hours after it strayed', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayBuild();

  ctx.clock.advance(24 * ctx.hourMs);

  const report = await ctx.forget();

  expect(report.forgotten).not.toContain(ctx.getSession(stray));
});

test('it keeps a stray session whose late stop is refused and tries again on the next tick', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayBuild();

  ctx.clock.advance(25 * ctx.hourMs);
  ctx.worker.failNext('stop', { kind: 'refused', cause: 'other', reason: 'host kept awake' });

  const first = await ctx.forget();
  const afterFirst = await ctx.readAttempt(stray.id);
  const second = await ctx.forget();

  const received: unknown = [
    first.failed,
    ctx.listForgetCalls().length,
    afterFirst.sessionStoppedAt,
    second.forgotten,
  ];

  expect(received).toStrictEqual([[ctx.getSession(stray)], 1, null, [ctx.getSession(stray)]]);
});

test('it stops and forgets the late session of a stray with none, unconfirmed after 24 hours', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayWithoutSession();
  const late = await ctx.worker.start(stray.spawn);

  invariant(late.kind === 'started', 'the late spawn lands');

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const report = await ctx.forget();
  const after = await ctx.readAttempt(stray.attempt.id);

  const received: unknown = [
    stray.attempt.atcSession,
    await ctx.listStrays(),
    report.forgotten,
    after.atcSession,
    after.sessionForgottenAt,
  ];

  expect(received).toStrictEqual([null, [], [late.atcSession], late.atcSession, ctx.clock.now()]);
});

test('it forgets the later sessions when the lookup of a stray with no session throws', async () => {
  const ctx = await setupTest();
  const sessionless = await ctx.strayWithoutSession();
  const stray = await ctx.strayBuild();

  const fault = new Error('atc gave no answer');

  const silent: WorkerKind = { ...ctx.worker, reconcile: () => Promise.reject(fault) };

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const report = await ctx.forgetWith(silent);
  const after = await ctx.readAttempt(sessionless.attempt.id);

  expect([report, after.sessionForgottenAt]).toStrictEqual([
    {
      forgotten: [ctx.getSession(stray)],
      failed: [],
      unread: [{ attempt: sessionless.attempt.id, error: fault }],
      unsaved: [],
    },
    null,
  ]);
});

test('it closes the cleanup of a stray whose session never appeared in 24 hours', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayWithoutSession();

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const report = await ctx.forget();
  const after = await ctx.readAttempt(stray.attempt.id);
  const again = await ctx.forget();

  expect([report, after.sessionForgottenAt, again]).toStrictEqual([
    { forgotten: [], failed: [], unread: [], unsaved: [] },
    ctx.clock.now(),
    { forgotten: [], failed: [], unread: [], unsaved: [] },
  ]);
});

test('it saves the transcript of a settled session, then forgets the session', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  ctx.worker.setTranscript(session, [
    { role: 'user', text: 'Build the widget.', tools: [], at: failed.startedAt },
    { role: 'assistant', text: 'I stopped.', tools: [], at: null },
  ]);

  const report = await ctx.forget();
  const row = await ctx.readTranscriptRow(failed);

  expect({ report, row, calls: ctx.listSessionCalls() }).toStrictEqual({
    report: { forgotten: [session], failed: [], unread: [], unsaved: [] },
    row: {
      attempt: failed.id,
      state: 'saved',
      path: `${session}.jsonl.gz`,
      bytes: expect.any(Number),
      rows: 2,
      savedAt: ctx.clock.now(),
      error: null,
    },
    calls: ['readTranscript', 'forget'],
  });
});

test('it writes the archive file and its row before it asks the worker to forget the session', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);
  const seen: unknown[] = [];

  const watching: WorkerKind = {
    ...ctx.worker,
    forget: async (id) => {
      const row = await ctx.readTranscriptRow(failed);

      seen.push(ctx.archive.files.has(`${session}.jsonl.gz`), row?.state);

      return ctx.worker.forget(id);
    },
  };

  await ctx.forgetWith(watching);

  expect(seen).toStrictEqual([true, 'saved']);
});

test('it writes the session record and the exit detail as the header of the archive', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  const record = {
    session,
    target: 'worker-host',
    revision: 3,
    updatedAt: '2026-11-01T09:00:00Z',
    scope: {
      workspace: { path: '/tmp/boxxy-test/app', branch: 'feat/widget', repoURL: null, sha: null },
      worktrees: [],
      branches: [{ name: 'feat/widget', repo: 'example/app' }],
      pullRequests: [],
    },
  };

  ctx.worker.setSessionRecord(session, record);

  await ctx.forget();

  expect(ctx.archive.files.get(`${session}.jsonl.gz`)).toStrictEqual({
    header: { atcSession: session, record, exitDetail: failed.exitDetail },
    rows: [],
  });
});

test('it records the transcript missing with the error and forgets the session in the tick its read fails', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  const fault = new Error('atc gave no answer');

  ctx.worker.failNext('readTranscript', { kind: 'unknown', reason: fault.message });

  const report = await ctx.forget();
  const row = await ctx.readTranscriptRow(failed);

  expect({ report, row }).toStrictEqual({
    report: { forgotten: [session], failed: [], unread: [], unsaved: [{ session, error: fault }] },
    row: {
      attempt: failed.id,
      state: 'missing',
      path: null,
      bytes: null,
      rows: null,
      savedAt: null,
      error: 'atc gave no answer',
    },
  });
});

test('it records the transcript missing with the error and forgets the session in the tick its write fails', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  const fault = new Error('no space left on the disk');

  ctx.archive.failNextWrite(fault);

  const report = await ctx.forget();
  const row = await ctx.readTranscriptRow(failed);

  expect([report.forgotten, report.unsaved, row?.state, row?.error]).toStrictEqual([
    [session],
    [{ session, error: fault }],
    'missing',
    'no space left on the disk',
  ]);
});

test('it records the transcript missing at once for a session the worker no longer holds', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  ctx.worker.setSession(failed.id, { state: 'absent' });

  const report = await ctx.forget();
  const row = await ctx.readTranscriptRow(failed);

  expect([report.forgotten, report.unsaved, row?.state, row?.error]).toStrictEqual([
    [ctx.getSession(failed)],
    [],
    'missing',
    'atc lists no such session',
  ]);
});

test('it records the transcript missing at once for an agent whose transcript the worker cannot read', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  ctx.worker.setTranscriptUnsupported(
    session,
    'unsupported: atc reads no transcript of this agent',
  );

  const report = await ctx.forget();
  const row = await ctx.readTranscriptRow(failed);

  expect([report.forgotten, report.unsaved, row?.state, row?.error]).toStrictEqual([
    [session],
    [],
    'missing',
    'unsupported: atc reads no transcript of this agent',
  ]);
});

test('it records the transcript missing for a stray whose session never appeared', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayWithoutSession();

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  await ctx.forget();

  const row = await ctx.store.read((tx) => tx.readAttemptTranscript(stray.attempt.id));

  expect([row?.state, row?.error]).toStrictEqual(['missing', 'no session appeared for the spawn']);
});

test('it saves one archive for a kept session with a row for each attempt', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  const session = ctx.getSession(rework.first);

  await ctx.failAttempt(rework.second);

  ctx.worker.setTranscript(session, [
    { role: 'user', text: 'Build the widget.', tools: [], at: null },
    { role: 'user', text: 'Address the review.', tools: [], at: null },
  ]);

  ctx.clock.advance(24 * ctx.hourMs);

  await ctx.forget();

  const rows = [
    await ctx.readTranscriptRow(rework.first),
    await ctx.readTranscriptRow(rework.second),
  ];

  expect(rows.map((row) => [row?.state, row?.path])).toStrictEqual([
    ['saved', `${session}.jsonl.gz`],
    ['saved', `${session}.jsonl.gz`],
  ]);
});

test('it copies no transcript again when it tries a refused forget again', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  ctx.worker.setTranscript(session, [{ role: 'user', text: 'First.', tools: [], at: null }]);
  ctx.worker.failNext('forget', { kind: 'unknown', reason: 'atc gave no answer' });

  await ctx.forget();

  const stored = await ctx.readTranscriptRow(failed);

  ctx.worker.setTranscript(session, [{ role: 'user', text: 'Later.', tools: [], at: null }]);
  ctx.clock.advance(5000);

  const report = await ctx.forget();

  expect({
    forgotten: report.forgotten,
    rows: ctx.archive.files.get(`${session}.jsonl.gz`)?.rows,
    row: await ctx.readTranscriptRow(failed),
    calls: ctx.listSessionCalls(),
  }).toStrictEqual({
    forgotten: [session],
    rows: [{ role: 'user', text: 'First.', tools: [], at: null }],
    row: stored,
    calls: ['readTranscript', 'forget', 'forget'],
  });
});

test('it records the transcript missing and forgets the session when the copy runs past its budget', async () => {
  const ctx = await setupTest();
  const failed = await ctx.failBuild('stalled');

  const session = ctx.getSession(failed);

  const budget = new AbortController();

  const pending = Promise.withResolvers<never>();

  const stalled: WorkerKind = {
    ...ctx.worker,
    readTranscript: () => {
      budget.abort();

      return pending.promise;
    },
  };

  const report = await ctx.forgetWithin(stalled, budget.signal);
  const row = await ctx.readTranscriptRow(failed);

  expect({ report, row }).toStrictEqual({
    report: {
      forgotten: [session],
      failed: [],
      unread: [],
      unsaved: [{ session, error: expect.any(Error) }],
    },
    row: {
      attempt: failed.id,
      state: 'missing',
      path: null,
      bytes: null,
      rows: null,
      savedAt: null,
      error: 'the transcript copy ran past its 90-second budget',
    },
  });
});

test('it forgets every session of the pass when the store of a transcript row throws', async () => {
  const ctx = await setupTest();
  const first = await ctx.failBuild('stalled');
  const second = await ctx.failBuild('stalled');

  const fault = new Error('the database or disk is full');

  const full: ClaimStore = {
    ...ctx.store,
    exclusive: (work) =>
      ctx.store.exclusive((tx) =>
        work({
          ...tx,
          applyChange: (change) =>
            change.writes.some(
              (write) => write.op === 'insert' && write.table === 'attempt_transcripts',
            )
              ? Promise.reject(fault)
              : tx.applyChange(change),
        }),
      ),
  };

  const report = await ctx.forgetOn(full);

  expect(report).toStrictEqual({
    forgotten: [ctx.getSession(first), ctx.getSession(second)],
    failed: [],
    unread: [],
    unsaved: [
      { session: ctx.getSession(first), error: fault },
      { session: ctx.getSession(second), error: fault },
    ],
  });
});

test('it closes the cleanup of a stray with no session when the store of its missing row throws', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayWithoutSession();

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const fault = new Error('the database or disk is full');

  const full: ClaimStore = {
    ...ctx.store,
    exclusive: (work) =>
      ctx.store.exclusive((tx) =>
        work({
          ...tx,
          applyChange: (change) =>
            change.writes.some(
              (write) => write.op === 'insert' && write.table === 'attempt_transcripts',
            )
              ? Promise.reject(fault)
              : tx.applyChange(change),
        }),
      ),
  };

  const report = await ctx.forgetOn(full);
  const after = await ctx.readAttempt(stray.attempt.id);

  expect([report, after.sessionForgottenAt]).toStrictEqual([
    {
      forgotten: [],
      failed: [],
      unread: [],
      unsaved: [{ session: null, attempt: stray.attempt.id, error: fault }],
    },
    ctx.clock.now(),
  ]);
});

test('it stops a stray, saves its transcript, then forgets its session', async () => {
  const ctx = await setupTest();
  const stray = await ctx.strayBuild();

  ctx.clock.advance(24 * ctx.hourMs + 1000);

  const report = await ctx.forget();
  const after = await ctx.readAttempt(stray.id);
  const row = await ctx.readTranscriptRow(stray);

  expect({
    forgotten: report.forgotten,
    stoppedAt: after.sessionStoppedAt,
    state: row?.state,
    calls: ctx.listSessionCalls(),
  }).toStrictEqual({
    forgotten: [ctx.getSession(stray)],
    stoppedAt: ctx.clock.now(),
    state: 'saved',
    calls: ['stop', 'readTranscript', 'forget'],
  });
});
