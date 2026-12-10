import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { createScriptedSink } from '@boxxy/dispatch/test-utils/create-scripted-sink';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineProcess, defineStep, defineWorker } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { waitFor } from '@zgeoff/testing';
import { z } from 'zod';
import { startServer } from './start-server.ts';
import type { Client, Middleware, ServerParts, ServerPlugin } from './types.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const sink = createScriptedSink('jsonl-file', []);
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });

  const buildParts = (
    middleware: readonly Middleware[],
    sinks = [sink],
    more: readonly ServerPlugin[] = [],
  ): ServerParts => ({
    config: { hostname: '127.0.0.1', port: 0 },
    store,
    bundler: buildSourceBundler(),
    middleware,
    plugins: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        hosts: { writer: createScriptedWorker({ starts: [], readings: [] }) },
        functions: {},
        sinks,
      },
      ...more,
    ],
  });

  // The test's first middleware names the caller its client sends in this header, and names none for
  // a client that sends no header.
  const callerHeader = 'x-test-caller';

  const nameFromHeader: Middleware = (call, next) => {
    const caller = call.request.headers.get(callerHeader);

    if (call.caller === undefined && caller !== null) {
      call.caller = caller;
    }

    return next();
  };

  const start = async (
    middleware: readonly Middleware[],
    sinks = [sink],
    more: readonly ServerPlugin[] = [],
  ) => {
    const server = await startServer(buildParts([nameFromHeader, ...middleware], sinks, more));

    onTestFinished(() => server.stop());

    return {
      client: (caller: string | null): Client =>
        createORPCClient(
          new RPCLink({
            url: '/rpc',
            origin: server.url,
            headers: caller === null ? {} : { [callerHeader]: caller },
          }),
        ),
    };
  };

  return {
    sink,
    buildParts,
    start,
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
  };
}

test('it refuses a call that no middleware names a caller for, and records the refusal', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const refusal = await server
    .client(null)
    .versions.put({
      commit: '4be1c0de',
      files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({ code: 'call_refused', message: 'no caller' });

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'call.refused',
      item: null,
      at: expect.any(String),
      version: '',
      try: false,
      name: 'versions.put',
      caller: null,
      target: {},
      reason: 'no caller',
    },
  ]);
});

test('it writes one call.refused fact and puts no version for a call refused before next', async () => {
  const ctx = await setupTest();

  const server = await ctx.start([
    (call, next) =>
      call.name === 'versions.put' && call.caller !== 'owner'
        ? Promise.resolve({ kind: 'refused', reason: 'only the owner puts a version' })
        : next(),
  ]);

  const refusal = await server
    .client('lead-agent')
    .versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': buildNoteDeployment({
          outcomes: '{ drafted: z.object({ text: z.string() }), skipped: z.object({}) }',
        }),
        'prompts/draft.md': 'Draft the note.',
      },
    })
    .catch((error: unknown) => error);

  // Had the refused put gone live, this put would drop its `skipped` outcome and fail.
  const owned = await server.client('owner').versions.put({
    commit: '5ca1ab1e',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({
    code: 'call_refused',
    message: 'only the owner puts a version',
  });

  expect({ owned, facts }).toStrictEqual({
    owned: { hash: expect.stringMatching(/^[0-9a-f]{64}$/u), manifest: expect.any(Object) },
    facts: [
      expect.objectContaining({
        type: 'call.refused',
        caller: 'lead-agent',
        reason: 'only the owner puts a version',
      }),
    ],
  });
});

test('it returns the faults of a put as a declared error, and keeps no version', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const refusal = await server
    .client('owner')
    .versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': buildNoteDeployment({
          outcomes: '{ drafted: z.object({ text: z.string() }), skipped: z.object({}) }',
          pluginSettings: 'z.object({ voice: z.string() })',
        }),
        'prompts/draft.md': 'Draft the note.',
      },
    })
    .catch((error: unknown) => error);

  // Had the refused commit gone live, this put would drop its `skipped` outcome and fail.
  const next = await server.client('owner').versions.put({
    commit: '5ca1ab1e',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  expect(refusal).toMatchObject({
    code: 'version_refused',
    message: expect.stringMatching(/^The commit has 1 fault: \[\{"kind":"invalid-settings",/u),
  });

  expect(next).toMatchObject({ hash: expect.any(String) });
});

test("it puts a version whose recipe runs a process that the proc host's processes hold", async () => {
  const ctx = await setupTest();

  const check = defineStep({
    name: 'check',
    input: z.object({ path: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lint = defineProcess({ name: 'lint', step: check, settings: z.object({}) });

  const server = await ctx.start(
    [],
    [],
    [
      {
        plugin: definePlugin({ name: 'worker-process' }),
        hosts: { proc: createScriptedWorker({ starts: [], readings: [] }) },
        functions: {},
        processes: {
          lint: {
            process: lint,
            run: {
              command: () => ['lint'],
              env: () => ({}),
              outcome: () => Promise.resolve({ result: { outcome: 'passed', value: {} } }),
            },
          },
        },
      },
    ],
  );

  const put = await server.client('owner').versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': `
const { z } = require('zod');
const kit = require('@boxxy/kit');
const check = kit.defineStep({ name: 'check', input: z.object({ path: z.string() }), outcomes: { passed: z.object({}) } });
const lint = kit.defineProcess({ name: 'lint', step: check, settings: z.object({}) });
const tools = kit.definePlugin({ name: 'lint-tools', steps: [check], processes: [lint] });
const lintV1 = kit.defineRecipe(check, { name: 'lint-v1', worker: kit.proc(lint), settings: {}, attempts: 1, timeoutMinutes: null });
const review = kit.defineFlow({ name: 'review', input: z.object({ path: z.string() }), steps: { check }, recipes: { check: lintV1 }, run: async (item, steps) => { await steps.check.start('check/1', { path: item.fields.path }); return kit.end('checked'); } });
const change = kit.defineItemType({ name: 'change', schema: z.object({ path: z.string() }), flow: review });
module.exports = { default: kit.defineDeployment({ plugins: [tools], itemTypes: [change], limits: [], pools: [kit.definePool({ name: 'all', takes: { step: check }, order: (run) => [run.wantedAt] })] }) };
`,
    },
  });

  expect(put).toMatchObject({ hash: expect.any(String) });
});

test('it refuses a version whose recipe runs a process that a plug-in with no proc host holds', async () => {
  const ctx = await setupTest();

  const check = defineStep({
    name: 'check',
    input: z.object({ path: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lint = defineProcess({ name: 'lint', step: check, settings: z.object({}) });

  const server = await ctx.start(
    [],
    [],
    [
      {
        plugin: definePlugin({ name: 'lint-tools' }),
        hosts: {},
        functions: {},
        processes: {
          lint: {
            process: lint,
            run: {
              command: () => ['lint'],
              env: () => ({}),
              outcome: () => Promise.resolve({ result: { outcome: 'passed', value: {} } }),
            },
          },
        },
      },
    ],
  );

  const refusal = await server
    .client('owner')
    .versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': `
const { z } = require('zod');
const kit = require('@boxxy/kit');
const check = kit.defineStep({ name: 'check', input: z.object({ path: z.string() }), outcomes: { passed: z.object({}) } });
const lint = kit.defineProcess({ name: 'lint', step: check, settings: z.object({}) });
const tools = kit.definePlugin({ name: 'lint-tools', steps: [check], processes: [lint] });
const lintV1 = kit.defineRecipe(check, { name: 'lint-v1', worker: kit.proc(lint), settings: {}, attempts: 1, timeoutMinutes: null });
const review = kit.defineFlow({ name: 'review', input: z.object({ path: z.string() }), steps: { check }, recipes: { check: lintV1 }, run: async (item, steps) => { await steps.check.start('check/1', { path: item.fields.path }); return kit.end('checked'); } });
const change = kit.defineItemType({ name: 'change', schema: z.object({ path: z.string() }), flow: review });
module.exports = { default: kit.defineDeployment({ plugins: [tools], itemTypes: [change], limits: [], pools: [kit.definePool({ name: 'all', takes: { step: check }, order: (run) => [run.wantedAt] })] }) };
`,
      },
    })
    .catch((error: unknown) => error);

  expect(refusal).toMatchObject({
    code: 'version_refused',
    message:
      'The commit has 1 fault: [{"kind":"unknown-process","recipe":"lint-v1","process":"lint"}]',
  });
});

test('it refuses a version whose recipe runs a process that no plug-in hosts', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], []);

  const refusal = await server
    .client('owner')
    .versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': `
const { z } = require('zod');
const kit = require('@boxxy/kit');
const check = kit.defineStep({ name: 'check', input: z.object({ path: z.string() }), outcomes: { passed: z.object({}) } });
const lint = kit.defineProcess({ name: 'lint', step: check, settings: z.object({}) });
const tools = kit.definePlugin({ name: 'lint-tools', steps: [check], processes: [lint] });
const lintV1 = kit.defineRecipe(check, { name: 'lint-v1', worker: kit.proc(lint), settings: {}, attempts: 1, timeoutMinutes: null });
const review = kit.defineFlow({ name: 'review', input: z.object({ path: z.string() }), steps: { check }, recipes: { check: lintV1 }, run: async (item, steps) => { await steps.check.start('check/1', { path: item.fields.path }); return kit.end('checked'); } });
const change = kit.defineItemType({ name: 'change', schema: z.object({ path: z.string() }), flow: review });
module.exports = { default: kit.defineDeployment({ plugins: [tools], itemTypes: [change], limits: [], pools: [kit.definePool({ name: 'all', takes: { step: check }, order: (run) => [run.wantedAt] })] }) };
`,
      },
    })
    .catch((error: unknown) => error);

  expect(refusal).toMatchObject({
    code: 'version_refused',
    message:
      'The commit has 1 fault: [{"kind":"unknown-process","recipe":"lint-v1","process":"lint"}]',
  });
});

test('it refuses every draft with a declared error', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const put = server.client('owner').draft.put({
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    baseCommit: '4be1c0de',
  });

  expect(put).rejects.toMatchObject({
    code: 'draft_refused',
    message:
      'The server refuses every draft until its host denies an evaluator the network and the filesystem.',
  });
});

test('it refuses a call made through call.boxxy more than 4 calls deep', async () => {
  const ctx = await setupTest();

  const server = await ctx.start([
    async (call, next) => {
      if (call.name === 'draft.put') {
        await call.boxxy.draft.put({ files: {}, baseCommit: '4be1c0de' });
      }

      return next();
    },
  ]);

  const refusal = await server
    .client('owner')
    .draft.put({ files: {}, baseCommit: '4be1c0de' })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({ code: 'call_refused', message: 'too deep' });

  expect(facts).toStrictEqual([
    expect.objectContaining({
      type: 'call.refused',
      name: 'draft.put',
      caller: 'owner',
      reason: 'too deep',
    }),
  ]);
});

test('it records the caller a middleware names through call.as on what that call writes', async () => {
  const ctx = await setupTest();

  const server = await ctx.start([
    async (call, next) => {
      if (call.name === 'versions.put') {
        const asAuditor = call.as('auditor');

        await asAuditor.draft.put({ files: {}, baseCommit: '4be1c0de' }).catch(() => null);
      }

      return next();
    },
    (call, next) =>
      call.name === 'draft.put' && call.caller === 'auditor'
        ? Promise.resolve({ kind: 'refused', reason: 'an auditor puts no draft' })
        : next(),
  ]);

  await server.client('owner').versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    expect.objectContaining({
      type: 'call.refused',
      name: 'draft.put',
      caller: 'auditor',
      reason: 'an auditor puts no draft',
    }),
  ]);
});

test('it sends each fact the server writes to the sinks the plug-ins bring', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  await server
    .client(null)
    .draft.put({ files: {}, baseCommit: '4be1c0de' })
    .catch(() => null);

  await waitFor(() => {
    expect(ctx.sink.batches).toStrictEqual([[1]]);
  });
});

test('it logs the reason a sink answers retry with once, however many passes it repeats', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = await setupTest();

  const sink = createScriptedSink('jsonl-file', [
    { kind: 'retry', reason: 'ENOENT: no such file or directory' },
    { kind: 'retry', reason: 'ENOENT: no such file or directory' },
  ]);

  const server = await ctx.start([], [sink]);

  await server
    .client(null)
    .draft.put({ files: {}, baseCommit: '4be1c0de' })
    .catch(() => null);

  await waitFor(() => {
    expect(sink.batches).toStrictEqual([[1], [1], [1]]);
  });

  expect(stderr.mock.calls).toStrictEqual([
    [
      "the sink jsonl-file couldn't take its next batch: ENOENT: no such file or directory; the server sends it again each pass\n",
    ],
  ]);
});

test('it refuses to start with no middleware', async () => {
  const ctx = await setupTest();

  expect(startServer(ctx.buildParts([]))).rejects.toThrow(
    "the server can't start: middleware is empty: list at least one middleware",
  );
});
