import { expect, test } from 'bun:test';
import { fileItem } from '@boxxy/dispatch';
import { buildMockUsage } from '@boxxy/dispatch/test-utils/build-mock-usage';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createVersions } from '@boxxy/versions';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { buildSourceFiles } from '@boxxy/versions/test-utils/build-source-files';
import { createInProcessHost } from '@boxxy/versions/test-utils/create-in-process-host';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { createDrafts } from '../drafts/create-drafts.ts';
import { makeExpiryPass } from '../drafts/make-expiry-pass.ts';
import { buildHostedWorkers } from '../plugins/build-hosted-workers.ts';
import { createLiveVersion } from '../versions/create-live-version.ts';
import { createDispatcher } from './create-dispatcher.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const clock = createFakeClock({ startMs: 1000 });
  const drafts = createDrafts();
  const live = createLiveVersion();

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }],
  });

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host: createInProcessHost(),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [] },
    judges: [],
    acceptsDrafts: true,
  });

  const dispatcher = createDispatcher({
    store,
    versions,
    live,
    workers: buildHostedWorkers(
      [{ plugin: definePlugin({ name: 'writing' }), hosts: { writer: worker }, functions: {} }],
      worker,
    ),
    isTryExpired: drafts.isTryExpired,
    clock,
    log: () => {},
  });

  return {
    store,
    clock,
    drafts,
    worker,
    versions,
    live,
    runPass: dispatcher.runPass,
    runExpiryPass: makeExpiryPass({ store, drafts, clock }),

    putLive: async () => {
      const put = await versions.put({
        commit: '4be1c0de',
        files: buildSourceFiles({
          'deployment.js': buildNoteDeployment(),
          'prompts/draft.md': 'Draft the note.',
        }),
      });

      invariant(put.ok, 'the put was refused');

      live.set(put.value);

      return put.value;
    },

    readEvaluation: (item: string) =>
      store.withTransaction((transaction) => transaction.readEvaluation(item)),

    readOpenAttempts: () => store.withTransaction((transaction) => transaction.readOpenAttempts()),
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
