import { expect, onTestFinished, test } from 'bun:test';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineStep, defineWorker } from '@boxxy/kit';
import type { StartOutcome } from '@boxxy/model';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { startServer } from '../start-server.ts';
import type { Client } from '../types.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  const draft = defineStep({
    name: 'draft',
    input: z.object({ brief: z.string() }),
    outcomes: { drafted: z.object({ text: z.string() }) },
  });

  const writer = defineWorker({
    name: 'writer',
    settings: z.object({ prompt: z.string() }),
    can: { continue: true },
  });

  // Each start records the commit it started from, and each attempt drafts the brief it was given,
  // marked with its start's number.
  let starts = 0;
  const briefs: string[] = [];

  const worker = createScriptedWorker({
    starts: Array.from({ length: 12 }, (_, index): StartOutcome => ({
      kind: 'started',
      session: `ses_${index + 1}`,
      recorded: { startCommit: `c${index + 1}` },
    })),
    readings: [],
  });

  const host = {
    ...worker,
    start: (request: Parameters<typeof worker.start>[0]) => {
      starts += 1;

      const input = z.object({ brief: z.string() }).parse(request.input);

      briefs.push(`${input.brief}+${starts}`);

      return worker.start(request);
    },
    read: () => {
      const text = briefs.shift();

      invariant(text !== undefined, 'the worker read an attempt it never started');

      return Promise.resolve({
        kind: 'done' as const,
        outcome: 'drafted',
        value: { text },
        usage: { kind: 'unavailable' as const },
      });
    },
  };

  const server = await startServer({
    config: { hostname: '127.0.0.1', port: 0, drafts: 'accepted' },
    store,
    bundler: buildSourceBundler(),
    middleware: [
      (call, next) => {
        call.caller ??= 'owner';

        return next();
      },
    ],
    plugins: [
      {
        plugin: definePlugin({ name: 'writing', steps: [draft], workers: [writer] }),
        hosts: { writer: host },
        functions: {},
      },
    ],
  });

  onTestFinished(() => server.stop());

  const owner: Client = createORPCClient(new RPCLink({ url: '/rpc', origin: server.url }));

  return {
    owner,
    requests: worker.requests,

    // a draft whose `write` flow runs `run`, on a writer that can continue a session
    putDraft: (run: string) =>
      owner.draft.put({
        files: {
          'deployment.js': buildNoteDeployment({ run, canContinue: true }),
          'prompts/draft.md': 'Draft the note.',
        },
        baseCommit: '4be1c0de',
      }),
    readHistory: (item: string) =>
      store.withTransaction((transaction) => transaction.readHistory(item)),
    readTryItems: async () => {
      const items = await store.withTransaction((transaction) => transaction.readItems({}));

      return items.filter((item) => item.try !== null);
    },

    // The live version runs `run`, and the past item `note-1` runs on it to its end.
    seed: {
      pastItem: async (run: string) => {
        await owner.versions.put({
          commit: '4be1c0de',
          files: {
            'deployment.js': buildNoteDeployment({ run, canContinue: true }),
            'prompts/draft.md': 'Draft the note.',
          },
        });

        await owner.item.file({
          type: 'note',
          key: 'note-1',
          title: 'A note',
          fields: { brief: 'tides' },
        });

        await waitFor(async () => {
          const item = await owner.item.get({ item: 'note-1' });

          invariant(!item.live, 'the past item has not ended');
        });
      },
    },
  };
}

test('it files a copy that holds the history up to the first claim under at, and runs from there', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); const three = await steps.draft.start('draft/3', { brief: two.value.text }); return kit.end('drafted', three.value); }";

  await ctx.seed.pastItem(run);

  const past = await ctx.readHistory('note-1');
  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-1', at: 'draft/2' });
  const copied = await ctx.readHistory(filed.item);

  expect(copied).toStrictEqual(past.slice(0, 1));
});

test('it starts the run under at from the past attempt under at, and every other run from nothing', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); const three = await steps.draft.start('draft/3', { brief: two.value.text }); return kit.end('drafted', three.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-1', at: 'draft/2' });

  await waitFor(async () => {
    const item = await ctx.owner.item.get({ item: filed.item });

    invariant(!item.live, 'the try item has not ended');
  });

  const tried = ctx.requests
    .filter((request) => request.try !== null)
    .map((request) => [request.input, request.rerun]);

  expect(tried).toStrictEqual([
    [{ brief: 'tides+1' }, { startCommit: 'c2' }],
    [{ brief: 'tides+1+4' }, null],
  ]);
});

test('it compares each run the try settled with the past run under its key', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-1', at: 'draft/2' });

  await waitFor(async () => {
    const item = await ctx.owner.item.get({ item: filed.item });

    invariant(!item.live, 'the try item has not ended');
  });

  const got = await ctx.owner.try.get({ try: filed.try });

  expect(got).toStrictEqual({
    filed: {
      try: filed.try,
      item: filed.item,
      version: draft.version,
      from: 'note-1',
      at: 'draft/2',
    },
    state: { live: false, verdict: expect.objectContaining({ kind: 'end', reason: 'drafted' }) },
    settled: [
      {
        key: 'draft/2',
        outcome: 'drafted',
        usage: { kind: 'unavailable' },
        minutes: expect.any(Number),
      },
    ],
    compared: [
      {
        key: 'draft/2',
        past: { outcome: 'drafted', usage: { kind: 'unavailable' }, minutes: expect.any(Number) },
        valueDiff: ['text'],
      },
    ],
  });
});

test("it refuses a copy at a key the draft's flow does not ask for, and files nothing", async () => {
  const ctx = await setupTest();

  await ctx.seed.pastItem(
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }",
  );

  const draft = await ctx.putDraft(
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }",
  );

  const refusal = await ctx.owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/2' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({
      code: 'try_key_not_wanted',
      message: "The draft's flow does not ask for draft/2 after the copied history.",
      data: expect.objectContaining({ next: 'boxxy plan' }),
    }),
    tries: [],
  });
});

test('it refuses a copy at a key the past item never ran, and files nothing', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);

  const refusal = await ctx.owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/9' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({ code: 'try_key_not_wanted' }),
    tries: [],
  });
});

test("it refuses a copy at a key whose run continues another run's session, and names the chain's first key", async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }, { continues: 'draft/1' }); const three = await steps.draft.start('draft/3', { brief: two.value.text }, { continues: 'draft/2' }); return kit.end('drafted', three.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);

  const refusal = await ctx.owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/3' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({
      code: 'try_key_continues',
      message: "The run at draft/3 continues draft/2's session, which a copy can't carry.",
      data: expect.objectContaining({
        next: `boxxy try --draft ${draft.draft} --from note-1 --at draft/1`,
      }),
    }),
    tries: [],
  });
});

test('it files a copy at the first key of a chain of sessions', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }, { continues: 'draft/1' }); return kit.end('drafted', two.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-1', at: 'draft/1' });

  expect(filed).toStrictEqual({ try: expect.stringMatching(/^t_/u), item: `try/${filed.try}` });
});
