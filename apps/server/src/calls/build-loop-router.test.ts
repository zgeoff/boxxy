import { expect, test } from 'bun:test';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineStep, defineWorker } from '@boxxy/kit';
import type { StartOutcome } from '@boxxy/model';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { seedBodyInFields } from '@boxxy/store-sqlite/test-utils/seed-body-in-fields';
import { seedBrokenVersions } from '@boxxy/store-sqlite/test-utils/seed-broken-versions';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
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

  const start = async () => {
    const server = await startServer({
      config: { hostname: '127.0.0.1', port: 0, drafts: 'accepted' },
      store,
      loopIntervals: { dispatchMs: 20, sendMs: 20 },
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

    // These cleanups run last first, so the server stops before its store closes.
    registerTestCleanup(() => server.stop());

    const client: Client = createORPCClient(new RPCLink({ url: '/rpc', origin: server.url }));

    return { server, client };
  };

  const first = await start();

  const owner = first.client;

  return {
    owner,
    sqlite,
    requests: worker.requests,

    // Calls one MCP tool as a client the middleware names the owner, and answers the JSON-RPC
    // result, which comes as the last event of a stream.
    callTool: async (name: string, args: Readonly<Record<string, unknown>>) => {
      const response = await first.server.serveMCP(
        new Request('https://boxxy.example/mcp', {
          method: 'POST',
          headers: {
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: { name, arguments: args },
          }),
        }),
        {
          token: 'tok_owner',
          clientId: 'owner',
          scopes: ['read', 'write'],
          resourceMetadataUrl: 'https://boxxy.example/.well-known/oauth-protected-resource',
        },
      );

      const text = await response.text();

      const data = text.split('\n').findLast((line) => line.startsWith('data: ')) ?? text;
      const body: unknown = JSON.parse(data.replace(/^data: /u, ''));

      return z.object({ result: z.unknown() }).parse(body).result;
    },

    // The server stops and starts again on the same store. Answers the new server's client. With
    // `isSavedVersionBroken`, the saved bundle no longer loads, so the server starts with no live
    // version.
    restart: async (isSavedVersionBroken = false) => {
      await first.server.stop();

      if (isSavedVersionBroken) {
        seedBrokenVersions(sqlite);
      }

      const second = await start();

      return second.client;
    },

    // a draft whose `write` flow runs `run`, on a writer that can continue a session
    putDraft: (run: string) =>
      owner.draft.put({
        files: {
          'deployment.js': buildNoteDeployment({ run, canContinue: true }),
          'prompts/draft.md': 'Draft the note.',
        },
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

test('it starts the run under at when the flow races it against another run', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const quick = steps.draft.start('draft/quick', { brief: 'quick' }); const careful = steps.draft.start('draft/careful', { brief: 'careful' }); const winner = await kit.first([quick, careful]); quick.cancel(); careful.cancel(); return kit.end('drafted', winner.result.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);

  const filed = await ctx.owner.try.file({
    draft: draft.draft,
    from: 'note-1',
    at: 'draft/careful',
  });

  await waitFor(async () => {
    const item = await ctx.owner.item.get({ item: filed.item });

    invariant(!item.live, 'the try item has not ended');
  });

  const tried = ctx.requests
    .filter((request) => request.try !== null)
    .map((request) => [request.input, request.rerun === null ? null : 'rerun'])
    .toSorted(([left], [right]) => JSON.stringify(left).localeCompare(JSON.stringify(right)));

  expect(tried).toStrictEqual([
    [{ brief: 'careful' }, 'rerun'],
    [{ brief: 'quick' }, null],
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
        input: { brief: 'tides+1' },
        key: 'draft/2',
        outcome: 'drafted',
        usage: { kind: 'unavailable' },
        minutes: expect.any(Number),
      },
    ],
    compared: [
      {
        key: 'draft/2',
        past: {
          input: { brief: 'tides+1' },
          outcome: 'drafted',
          usage: { kind: 'unavailable' },
          minutes: expect.any(Number),
        },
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
      message: "The draft's flow does not ask for draft/2 after the history copied from note-1.",
      data: expect.objectContaining({ next: 'boxxy history pull note-1' }),
    }),
    tries: [],
  });
});

test('it refuses a new try with a body in its fields before any version is live, names the top-level body, and files nothing', async () => {
  const ctx = await setupTest();

  const draft = await ctx.putDraft(
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }",
  );

  const refusal = await ctx.owner.try
    .file({
      draft: draft.draft,
      type: 'note',
      title: 'A note',
      fields: { brief: 'tides', body: 'The note on tides.' },
    })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({
      code: 'fields_refused',
      message:
        "The item type note refuses the fields: fields.body: put the item's text in the top-level body field, the item's one body",
    }),
    tries: [],
  });
});

test('it refuses a new try with a field the item type would drop, names the field, and files nothing', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);

  const refusal = await ctx.owner.try
    .file({
      draft: draft.draft,
      type: 'note',
      title: 'A note',
      fields: { brief: 'tides', owner: 'ops' },
    })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({
      code: 'fields_refused',
      message:
        'The item type note refuses the fields: fields.owner: the item type has no field owner',
    }),
    tries: [],
  });
});

test('it files and runs a copy of a past child item whose stored fields hold a key the item type drops', async () => {
  const ctx = await setupTest();

  // note-1 files the child note-2 with an owner the note schema drops, which a child filing keeps
  const run =
    "async (item, steps, tools) => { if (item.key === 'note-1') { await tools.items.file('note', 'note-2', { title: 'A child note', fields: { brief: 'tides', owner: 'ops' } }); } const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.seed.pastItem(run);

  const past = await ctx.owner.item.get({ item: 'note-2' });
  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-2', at: 'draft/1' });

  const copy = await waitFor(async () => {
    const read = await ctx.owner.item.get({ item: filed.item });

    expect(read.live).toBe(false);

    return read;
  });

  const why = await ctx.owner.item.why({ item: filed.item });

  expect({ past: past.fields, fields: copy.fields, verdict: why.verdict }).toStrictEqual({
    past: { brief: 'tides', owner: 'ops' },
    fields: { brief: 'tides', owner: 'ops' },
    verdict: {
      kind: 'end',
      reason: 'drafted',
      value: { text: expect.stringMatching(/^tides\+\d+$/u) },
    },
  });
});

test('it refuses a copy of a past item whose stored fields hold a body, names a fresh try, and files nothing', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.seed.pastItem(run);

  seedBodyInFields(ctx.sqlite, { item: 'note-1', body: 'The note on tides.' });

  const draft = await ctx.putDraft(run);

  const refusal = await ctx.owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/1' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({
      code: 'fields_refused',
      message:
        "The past item note-1 holds its text in fields.body, which no item filed now may hold, so a try can't copy it. File a fresh try on the draft with the text in the top-level body input.",
      data: expect.objectContaining({ next: 'boxxy try --help' }),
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
      message: `The run at draft/3 continues draft/2's session, which a copy can't carry. To try that session, copy note-1 at draft/1, its first run, on the draft ${draft.draft}.`,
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

test.each([
  {
    name: 'ends the item',
    run: "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('skipped'); }",
  },
  {
    name: 'cancels the run',
    run: "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = steps.draft.start('draft/2', { brief: one.value.text }); two.cancel(); return kit.hold('waiting for a person'); }",
  },
])(
  "it refuses a copy at a key the draft's flow starts and then $name, and files nothing",
  async (row) => {
    const ctx = await setupTest();

    await ctx.seed.pastItem(
      "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }",
    );

    const draft = await ctx.putDraft(row.run);

    const refusal = await ctx.owner.try
      .file({ draft: draft.draft, from: 'note-1', at: 'draft/2' })
      .catch((error: unknown) => error);

    const tries = await ctx.readTryItems();

    expect({ refusal, tries }).toStrictEqual({
      refusal: expect.objectContaining({ code: 'try_key_not_wanted' }),
      tries: [],
    });
  },
);

test('it refuses a copy whose chain of sessions loops back on itself, and files nothing', async () => {
  const ctx = await setupTest();

  await ctx.seed.pastItem(
    "async (item, steps) => { for (const key of ['draft/1', 'draft/a', 'draft/x', 'draft/b', 'draft/c']) { await steps.draft.start(key, { brief: key }); } return kit.end('drafted'); }",
  );

  // Before draft/x lands, draft/a continues draft/b; after it lands, draft/b continues draft/a.
  const draft = await ctx.putDraft(
    "async (item, steps) => { await steps.draft.start('draft/1', { brief: 'one' }); const x = steps.draft.start('draft/x', { brief: 'x' }); let landed = false; x.then(() => { landed = true; }); await Promise.resolve(); await Promise.resolve(); if (!landed) { const b = steps.draft.start('draft/b', { brief: 'b' }); const a = steps.draft.start('draft/a', { brief: 'a' }, { continues: 'draft/b' }); await a; await b; await x; return kit.end('drafted'); } const a = steps.draft.start('draft/a', { brief: 'a' }); const b = steps.draft.start('draft/b', { brief: 'b' }, { continues: 'draft/a' }); const c = steps.draft.start('draft/c', { brief: 'c' }, { continues: 'draft/b' }); await a; await b; await c; return kit.end('drafted'); }",
  );

  const refusal = await ctx.owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/c' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({ code: 'try_key_continues' }),
    tries: [],
  });
});

test('it copies a past try whose flow waited on a filed item, and files that item no second time', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps, tools) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); if (item.title === 'A child') { return kit.end('drafted', one.value); } await tools.items.file('note', 'child', { title: 'A child', fields: { brief: one.value.text } }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }";

  await ctx.owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildNoteDeployment({ run, canContinue: true }),
      'prompts/draft.md': 'Draft the note.',
    },
  });

  const draft = await ctx.putDraft(run);

  const first = await ctx.owner.try.file({
    draft: draft.draft,
    type: 'note',
    title: 'A note',
    fields: { brief: 'tides' },
  });

  await waitFor(async () => {
    const item = await ctx.owner.item.get({ item: first.item });

    invariant(!item.live, 'the first try item has not ended');
  });

  const copy = await ctx.owner.try.file({ draft: draft.draft, from: first.item, at: 'draft/2' });

  await waitFor(async () => {
    const item = await ctx.owner.item.get({ item: copy.item });

    invariant(!item.live, 'the copy has not ended');
  });

  const tries = await ctx.readTryItems();

  expect(tries.map((item) => item.key).toSorted()).toStrictEqual(
    [first.item, `${first.try}/child`, copy.item].toSorted(),
  );
});

test("it holds a copy whose later run continues a session that only the past item's history holds", async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); await steps.draft.start('draft/x', { brief: 'x' }); const two = await steps.draft.start('draft/2', { brief: one.value.text }, { continues: 'draft/1' }); return kit.end('drafted', two.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);
  const filed = await ctx.owner.try.file({ draft: draft.draft, from: 'note-1', at: 'draft/x' });

  await waitFor(async () => {
    const got = await ctx.owner.try.get({ try: filed.try });

    invariant(got.state.verdict?.kind === 'hold', 'the try item does not hold');
  });

  const why = await ctx.owner.item.why({ item: filed.item });

  const tried = ctx.requests
    .filter((request) => request.try !== null)
    .map((request) => request.input);

  expect({ verdict: why.verdict, wanted: why.wanted, tried }).toStrictEqual({
    verdict: {
      kind: 'hold',
      reason: "draft/2 continues draft/1's session, which the copy can't carry",
      key: null,
    },
    wanted: [],
    tried: [{ brief: 'x' }],
  });
});

test('it refuses a copy while the server has no live version after a restart, and files nothing', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }";

  await ctx.seed.pastItem(run);

  const owner = await ctx.restart(true);

  const draft = await owner.draft.put({
    files: {
      'deployment.js': buildNoteDeployment({ run, canContinue: true }),
      'prompts/draft.md': 'Draft the note.',
    },
  });

  const refusal = await owner.try
    .file({ draft: draft.draft, from: 'note-1', at: 'draft/2' })
    .catch((error: unknown) => error);

  const tries = await ctx.readTryItems();

  expect({ refusal, tries }).toStrictEqual({
    refusal: expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }),
    tries: [],
  });
});

test('it refuses an unknown try, and names the list that shows each try item', async () => {
  const ctx = await setupTest();
  const refusal = await ctx.owner.try.get({ try: 't_unknown' }).catch((error: unknown) => error);

  expect(refusal).toMatchObject({
    code: 'item_not_found',
    data: expect.objectContaining({ next: 'boxxy item list' }),
  });
});

test('it files a new try item from a boxxy_try_file tool call', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildNoteDeployment({ run, canContinue: true }),
      'prompts/draft.md': 'Draft the note.',
    },
  });

  const draft = await ctx.putDraft(run);

  const called = await ctx.callTool('boxxy_try_file', {
    draft: draft.draft,
    type: 'note',
    title: 'A note',
    fields: { brief: 'tides' },
  });

  const tries = await ctx.readTryItems();

  expect(called).toStrictEqual({
    content: [{ type: 'text', text: expect.any(String) }],
    structuredContent: { try: expect.any(String), item: expect.stringMatching(/^try\//u) },
  });

  expect(tries.map((item) => [item.key, item.title])).toStrictEqual([
    [expect.stringMatching(/^try\//u), 'A note'],
  ]);
});

test('it files a copy of a past item from a boxxy_try_file tool call', async () => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); const two = await steps.draft.start('draft/2', { brief: one.value.text }); return kit.end('drafted', two.value); }";

  await ctx.seed.pastItem(run);

  const draft = await ctx.putDraft(run);

  const called = await ctx.callTool('boxxy_try_file', {
    draft: draft.draft,
    from: 'note-1',
    at: 'draft/2',
  });

  const filed = z
    .object({ structuredContent: z.object({ try: z.string(), item: z.string() }) })
    .parse(called).structuredContent;

  const got = await ctx.owner.try.get({ try: filed.try });

  expect(got.filed).toStrictEqual({
    try: filed.try,
    item: filed.item,
    version: expect.any(String),
    from: 'note-1',
    at: 'draft/2',
  });
});

test.each([
  { way: 'only a draft', input: {} },
  { way: 'a new item with no fields', input: { type: 'note', title: 'A note' } },
  { way: 'a copy with no at', input: { from: 'note-1' } },
  {
    way: 'both forms',
    input: { type: 'note', title: 'A note', fields: { brief: 'tides' }, from: 'note-1', at: 'x/1' },
  },
])('it refuses a try on /rpc with $way, names each form, and files nothing', async (row) => {
  const ctx = await setupTest();

  const run =
    "async (item, steps) => { const one = await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted', one.value); }";

  await ctx.owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildNoteDeployment({ run, canContinue: true }),
      'prompts/draft.md': 'Draft the note.',
    },
  });

  const draft = await ctx.putDraft(run);

  const tried = ctx.owner.try.file({ draft: draft.draft, ...row.input });

  await expect(tried).rejects.toMatchObject({
    code: 'BAD_REQUEST',
    data: {
      issues: [
        {
          message:
            'Pass draft with either type, title and fields, and body if you like, to file a new item, or from and at to copy a past item. Pass no parameter from the other form.',
          path: [],
        },
      ],
    },
  });

  const tries = await ctx.readTryItems();

  expect(tries).toStrictEqual([]);
});

test('it refuses a boxxy_try_file tool call that mixes the two forms, and names each form', async () => {
  const ctx = await setupTest();

  const called = await ctx.callTool('boxxy_try_file', {
    draft: 'd_7c1e',
    type: 'note',
    title: 'A note',
    fields: { brief: 'tides' },
    from: 'note-1',
    at: 'draft/1',
  });

  expect(called).toStrictEqual({
    content: [
      {
        type: 'text',
        text: expect.stringContaining(
          'Pass draft with either type, title and fields, and body if you like, to file a new item, or from and at to copy a past item.',
        ),
      },
    ],
    isError: true,
  });
});
