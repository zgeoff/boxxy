import { expect, onTestFinished, spyOn, test } from 'bun:test';
import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockUsage } from '@boxxy/dispatch/test-utils/build-mock-usage';
import { createScriptedSink } from '@boxxy/dispatch/test-utils/create-scripted-sink';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import {
  defineFunction,
  definePlugin,
  defineProcess,
  defineReporter,
  defineStep,
  defineWorker,
} from '@boxxy/kit';
import { hostFunction, hostReporter } from '@boxxy/kit/server';
import type { Delivery } from '@boxxy/kit/server';
import type { Reading, StartOutcome, WorkerPort } from '@boxxy/model';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { seedBrokenVersions } from '@boxxy/store-sqlite/test-utils/seed-broken-versions';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { startServer } from './start-server.ts';
import { buildStampDeployment } from './test-utils/build-stamp-deployment.ts';
import type { Client, Middleware, ServerConfig, ServerParts, ServerPlugin } from './types.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const sink = createScriptedSink('jsonl-file', []);
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });

  const stamp = defineStep({
    name: 'stamp',
    input: z.object({ text: z.string() }),
    outcomes: { stamped: z.object({ text: z.string() }) },
  });

  const stampFunction = defineFunction({
    name: 'stamp',
    step: stamp,
    settings: z.object({ mark: z.string() }),
  });

  const notify = defineReporter({ name: 'notify', settings: z.object({}) });

  // The stamp function runs each queued run in turn, then stamps the text with the mark once the
  // queue runs out.
  const stampRuns: ((signal: AbortSignal) => Promise<never>)[] = [];
  const stampTries: ({ readonly id: string } | null)[] = [];
  const stampTimeouts: (number | null)[] = [];
  const deliveries: Delivery[] = [];

  // the writer's answers to its starts, read when the test starts the server
  const writerStarts: StartOutcome[] = [];

  // The writer of a test that restarts the server. It stands for a system outside the server, which
  // keeps its attempts across a restart, and answers each read with `reading`.
  const outside: {
    isHosting: boolean;
    reading: Reading;
    reads: number;
    stops: string[];
    useFastLoops: boolean;
  } = {
    isHosting: false,
    reading: { kind: 'going', lastActivityAt: 1, usage: buildMockUsage() },
    reads: 0,
    stops: [],
    useFastLoops: false,
  };

  const outsideWriter: WorkerPort = {
    start: () => Promise.resolve({ kind: 'started', session: 'ses_1', recorded: {} }),
    read: () => {
      outside.reads += 1;

      return Promise.resolve(outside.reading);
    },
    stop: (attempt) => {
      outside.stops.push(attempt.attemptId);

      return Promise.resolve('stopped');
    },
    forget: () => Promise.resolve('forgotten'),
  };

  // what the server asked of the store, and whether a save is to fail
  const order = { reloaded: false, readsBeforeReload: 0, failWrites: false };

  const watchedStore: DispatchStore = {
    withTransaction: (work) =>
      store.withTransaction((transaction) =>
        work({
          ...transaction,
          readOpenAttempts: (item) => {
            if (!order.reloaded) {
              order.readsBeforeReload += 1;
            }

            return transaction.readOpenAttempts(item);
          },
          readKeptVersions: async (reporters) => {
            const kept = await transaction.readKeptVersions(reporters);

            // A pass that starts before the load ends has the time to read the open attempts.
            for (let turn = 0; turn < 200; turn += 1) {
              await new Promise<void>((resolve) => {
                setImmediate(resolve);
              });
            }

            return kept;
          },
          removeUnusedVersions: async (reporters) => {
            await transaction.removeUnusedVersions(reporters);

            order.reloaded = true;
          },
          writeLiveVersion: (version) =>
            order.failWrites
              ? Promise.reject(new Error('the disk is full'))
              : transaction.writeLiveVersion(version),
        }),
      ),
  };

  // while true, the reporter answers retry to each delivery
  const reporterDown = { value: false };

  const buildParts = (
    middleware: readonly Middleware[],
    sinks = [sink],
    more: readonly ServerPlugin[] = [],
    config: Pick<ServerConfig, 'drafts' | 'evaluatorCommandPrefix'> = {},
  ): ServerParts => ({
    config: { hostname: '127.0.0.1', port: 0, drafts: 'refused', ...config },
    store: watchedStore,
    bundler: buildSourceBundler(),
    middleware,
    ...(outside.useFastLoops && { loopIntervals: { dispatchMs: 20, sendMs: 20 } }),
    plugins: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        hosts: {
          writer: outside.isHosting
            ? outsideWriter
            : createScriptedWorker({ starts: writerStarts, readings: [] }),
        },
        functions: {},
        sinks,
      },
      ...more,
      {
        plugin: definePlugin({
          name: 'stamping',
          steps: [stamp],
          functions: [stampFunction],
          reporters: [notify],
        }),
        hosts: {},
        functions: {
          stamp: hostFunction(stampFunction, (input, context) => {
            stampTries.push(context.try);
            stampTimeouts.push(context.timeoutMinutes);

            const queued = stampRuns.shift();

            return (
              queued?.(context.signal) ??
              Promise.resolve({
                outcome: 'stamped',
                value: { text: `${input.text}${context.settings.mark}` },
              })
            );
          }),
        },
        reporters: {
          notify: hostReporter(notify, (delivery) => {
            if (reporterDown.value) {
              return Promise.resolve({ kind: 'retry', reason: 'the channel is down' });
            }

            deliveries.push(delivery);

            return Promise.resolve({ kind: 'delivered' });
          }),
        },
      },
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
    config: Pick<ServerConfig, 'drafts' | 'evaluatorCommandPrefix'> = {},
  ) => {
    const server = await startServer(
      buildParts([nameFromHeader, ...middleware], sinks, more, config),
    );

    onTestFinished(() => server.stop());

    return {
      stop: server.stop,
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
    writerStarts,
    stampRuns,
    stampTries,
    stampTimeouts,
    deliveries,
    reporterDown,
    buildParts,
    start,
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),

    // from now on, no saved bundle loads, as after a server upgrade that removed a plug-in
    breakSavedVersions: (hash?: string) => {
      const target = hash === undefined ? {} : { hash };

      seedBrokenVersions(sqlite, target);
    },

    // from now on, the writer is a system outside the server, and the loops rest 20 ms
    hostOutsideWriter: () => {
      outside.isHosting = true;
      outside.useFastLoops = true;
    },

    outside,
    order,

    // from now on, the outside writer answers each read as done, with a text and a tag
    finishOutsideWork: () => {
      outside.reading = {
        kind: 'done',
        outcome: 'drafted',
        value: { text: 'hello', tag: 't' },
        usage: buildMockUsage(),
      };
    },

    // a commit of the note deployment; with outcomes, one that adds an outcome and an optional tag,
    // which a put of the version without them would drop
    buildNoteCommit: (widened: boolean) => {
      const widenedOptions = {
        outcomes:
          '{ drafted: z.object({ text: z.string(), tag: z.string().optional() }), extra: z.object({}) }',
      };

      const options = widened ? widenedOptions : {};

      return {
        commit: '4be1c0de',
        files: {
          'deployment.js': buildNoteDeployment(options),
          'prompts/draft.md': 'Draft the note.',
        },
      };
    },

    readSavedHashes: () =>
      z
        .array(z.object({ hash: z.string() }))
        .parse(sqlite.query('SELECT hash FROM versions ORDER BY hash').all())
        .map((row) => row.hash),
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

test('it refuses every draft with a declared error while its configuration refuses drafts', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'refused' });

  const put = server.client('owner').draft.put({
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  expect(put).rejects.toMatchObject({
    code: 'draft_refused',
    message:
      'The server refuses every draft until its configuration accepts drafts, once its host denies an evaluator the network and the filesystem.',
  });
});

test('it refuses a call made through call.boxxy more than 4 calls deep', async () => {
  const ctx = await setupTest();

  const server = await ctx.start([
    async (call, next) => {
      if (call.name === 'draft.put') {
        await call.boxxy.draft.put({ files: {} });
      }

      return next();
    },
  ]);

  const refusal = await server
    .client('owner')
    .draft.put({ files: {} })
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

        await asAuditor.draft.put({ files: {} }).catch(() => null);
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
    .draft.put({ files: {} })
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
    .draft.put({ files: {} })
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

test('it runs an item filed through item.file through a hosted function to its end', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const filed = await owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp the memo',
    fields: { text: 'hello' },
  });

  await waitFor(async () => {
    const item = await owner.item.get({ item: 'memo/1' });

    invariant(!item.live, 'the memo is still open');
  });

  const pulled = await owner.history.pull({ item: 'memo/1' });
  const facts = await ctx.readFacts();

  expect({ filed, pulled, facts: facts.map((fact) => fact.type) }).toStrictEqual({
    filed: { item: 'memo/1', filed: true },
    pulled: {
      item: {
        key: 'memo/1',
        type: 'memo',
        title: 'Stamp the memo',
        body: '',
        fields: { text: 'hello' },
      },
      entries: [
        {
          kind: 'attempt',
          sequence: 1,
          key: 'stamp/1',
          step: 'stamp',
          recipe: 'stamp-v1',
          version: expect.any(String),
          attemptId: expect.any(String),
          attempt: 1,
          input: { text: 'hello' },
          settled: { kind: 'done', outcome: 'stamped' },
          value: { text: 'hello!' },
        },
      ],
    },
    facts: ['item.filed', 'attempt.claimed', 'attempt.started', 'attempt.settled', 'item.ended'],
  });
});

test('it hands a hosted function the timeout of the recipe its attempt runs', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp the memo',
    fields: { text: 'hello' },
  });

  await waitFor(async () => {
    const item = await owner.item.get({ item: 'memo/1' });

    invariant(!item.live, 'the memo is still open');
  });

  expect(ctx.stampTimeouts).toStrictEqual([20]);
});

test('it files nothing under a key already filed, and says so', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const again = await owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp again',
    fields: { text: 'hi' },
  });

  expect(again).toStrictEqual({ item: 'memo/1', filed: false });
});

test('it files nothing under a key already filed before a restart, and says so', async () => {
  const ctx = await setupTest();
  const first = await ctx.start([]);

  const owner = first.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const restarted = await ctx.start([]);

  const again = await restarted
    .client('owner')
    .item.file({ type: 'memo', key: 'memo/1', title: 'Stamp again', fields: { text: 'hi' } });

  expect(again).toStrictEqual({ item: 'memo/1', filed: false });
});

test('it refuses a filing whose fields the item type refuses', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const filed = owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp',
    fields: { text: 4 },
  });

  expect(filed).rejects.toMatchObject({
    code: 'fields_refused',
    message: expect.stringMatching(/^The item type memo refuses the fields: fields\.text: /u),
  });
});

test('it refuses a filing with a body in its fields, names the top-level body, and stores no item', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const refusal = await owner.item
    .file({
      type: 'memo',
      key: 'memo/1',
      title: 'Stamp',
      fields: { text: 'hi', body: 'The memo to stamp.' },
    })
    .catch((error: unknown) => error);

  const read = await owner.item.get({ item: 'memo/1' }).catch((error: unknown) => error);

  expect({ refusal, read }).toMatchObject({
    refusal: {
      code: 'fields_refused',
      message: expect.stringContaining(
        "fields.body: put the item's text in the top-level body field",
      ),
    },
    read: { code: 'item_not_found' },
  });
});

test('it refuses a repeat filing with a body in its fields under a key already filed', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const again = owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp',
    fields: { text: 'hi', body: 'The memo to stamp.' },
  });

  expect(again).rejects.toMatchObject({
    code: 'fields_refused',
    message: expect.stringContaining('fields.body: put the item'),
  });
});

test('it refuses an edit with a body in its fields, names the top-level body, and keeps the fields', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({
    type: 'memo',
    key: 'memo/1',
    title: 'Stamp',
    body: 'The memo to stamp.',
    fields: { text: 'hi' },
  });

  const refusal = await owner.item
    .edit({ item: 'memo/1', fields: { text: 'hi', body: 'The new text.' } })
    .catch((error: unknown) => error);

  expect(refusal).toMatchObject({
    code: 'fields_refused',
    message: expect.stringContaining(
      "fields.body: put the item's text in the top-level body field",
    ),
    data: { next: 'boxxy item edit --help' },
  });

  const read = await owner.item.get({ item: 'memo/1' });

  expect(read).toStrictEqual({
    item: 'memo/1',
    type: 'memo',
    title: 'Stamp',
    body: 'The memo to stamp.',
    fields: { text: 'hi' },
    live: true,
  });
});

test.each([
  {
    fields: { text: 4, body: 'The new text.' },
    message:
      "The item type memo refuses the fields: fields.body: put the item's text in the top-level body field, the item's one body",
  },
  {
    fields: { text: 4 },
    message: expect.stringMatching(/^The item type memo refuses the fields: value\.text: /u),
  },
])(
  'it refuses an edit of fields $fields with the body issue first, else the schema issue',
  async (row) => {
    const ctx = await setupTest();
    const server = await ctx.start([]);

    const owner = server.client('owner');

    await owner.versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': buildStampDeployment({
          run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
        }),
      },
    });

    await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

    const edited = owner.item.edit({ item: 'memo/1', fields: row.fields });

    expect(edited).rejects.toMatchObject({
      code: 'fields_refused',
      message: row.message,
      data: { next: 'boxxy item edit --help' },
    });
  },
);

test('it holds a flow that files an item with a body in its fields, and stores no such item', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { if (item.key !== 'memo/1') { return kit.end('done'); } await tools.items.file('memo', 'part/1', { title: 'Part', fields: { text: 'hi', body: 'The part.' } }); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const why = await waitFor(async () => {
    const read = await owner.item.why({ item: 'memo/1' });

    expect(read.verdict).toMatchObject({ kind: 'hold', reason: 'flow fault' });

    return read;
  });

  const part = await owner.item.get({ item: 'part/1' }).catch((error: unknown) => error);

  expect(why).toStrictEqual({
    version: expect.any(String),
    flow: 'stamp',
    trigger: expect.any(Number),
    reads: ['part/1'],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    awaits: [],
    wanted: [],
    faults: [
      {
        kind: 'filing-refused',
        message:
          "the filing part/1 was refused: fields.body: put the item's text in the top-level body field, the item's one body",
      },
    ],
  });

  expect(part).toMatchObject({ code: 'item_not_found' });
});

test('it refuses a filing before any version is live', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const filed = server
    .client('owner')
    .item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  expect(filed).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
});

test('it delivers a message sent through item.send to the flow that awaits it', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { const answer = await tools.messages.next('goAhead'); return kit.end(answer.value.choice, { by: answer.by }); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'memo/1' });

    expect(why.awaits).toStrictEqual(['goAhead']);
  });

  const sent = await owner.item.send({
    item: 'memo/1',
    message: 'goAhead',
    value: { choice: 'skip' },
  });

  const ended = await waitFor(async () => {
    const facts = await ctx.readFacts();

    const end = facts.find((fact) => fact.type === 'item.ended');

    invariant(end, 'the memo has not ended');

    return end;
  });

  expect({ sent, ended }).toStrictEqual({
    sent: { item: 'memo/1', message: 'goAhead', sequence: expect.any(Number) },
    ended: expect.objectContaining({ reason: 'skip', value: { by: 'owner' } }),
  });
});

test('it hands the flow a sent message as the schema parsed it', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { const answer = await tools.messages.next('goAhead'); return kit.end(answer.value.choice); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
  await owner.item.send({ item: 'memo/1', message: 'goAhead', value: {} });

  const ended = await waitFor(async () => {
    const facts = await ctx.readFacts();

    const end = facts.find((fact) => fact.type === 'item.ended');

    invariant(end, 'the memo has not ended');

    return end;
  });

  expect(ended).toMatchObject({ reason: 'stamp' });
});

test.each([
  ['message_unknown', 'stop', { choice: 'skip' }],
  ['message_unknown', 'toString', { choice: 'skip' }],
  ['message_refused', 'goAhead', { choice: 'later' }],
])('it refuses a message with %s and writes nothing', async (code, message, value) => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const sent = await owner.item
    .send({ item: 'memo/1', message, value })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect({
    sent,
    received: facts.filter((fact) => fact.type === 'message.received'),
  }).toStrictEqual({
    sent: expect.objectContaining({ code }),
    received: [],
  });
});

test.each([
  ['a Map', 'z.string().transform((choice) => new Map([["choice", choice]]))'],
  ['a BigInt', 'z.string().transform((count) => BigInt(count))'],
])(
  'it refuses with message_refused a message its schema turns into %s, and writes nothing',
  async (_kind, goAhead) => {
    const ctx = await setupTest();
    const server = await ctx.start([]);

    const owner = server.client('owner');

    await owner.versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': buildStampDeployment({
          goAhead,
          run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
        }),
      },
    });

    await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

    const sent = await owner.item
      .send({ item: 'memo/1', message: 'goAhead', value: '42' })
      .catch((error: unknown) => error);

    const facts = await ctx.readFacts();

    expect({
      sent,
      received: facts.filter((fact) => fact.type === 'message.received'),
    }).toStrictEqual({
      sent: expect.objectContaining({
        code: 'message_refused',
        message: expect.stringMatching(/not JSON/u),
      }),
      received: [],
    });
  },
);

test('it delivers a report to the hosted reporter the flow binds it to, once its fact commits', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: item.fields.text }); await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(() => {
    expect(ctx.deliveries).toHaveLength(1);
  });

  expect(ctx.deliveries).toStrictEqual([
    {
      kind: 'report',
      sequence: expect.any(Number),
      item: 'memo/1',
      itemType: 'memo',
      key: 'status/1',
      report: 'status',
      value: { text: 'hi' },
    },
  ]);
});

test('it explains an item held on a key whose attempts ran out', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  ctx.stampRuns.push(() => Promise.reject(new Error('the ink ran dry')));

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const why = await waitFor(async () => {
    const read = await owner.item.why({ item: 'memo/1' });

    expect(read.verdict.kind).toBe('hold');

    return read;
  });

  expect(why).toStrictEqual({
    version: expect.any(String),
    flow: 'stamp',
    trigger: expect.any(Number),
    reads: ['stamp/1'],
    verdict: { kind: 'hold', reason: expect.any(String), key: 'stamp/1' },
    awaits: [],
    wanted: [
      { key: 'stamp/1', state: 'used-up', pool: null, ahead: null, limits: [], returned: null },
    ],
    faults: [],
  });
});

test('it explains an item held by a flow fault with the kind and message of each fault', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps) => { await Promise.all([steps.stamp.start('stamp/1', { text: 1 }), steps.stamp.start('stamp/2', { text: 2 })]); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const why = await waitFor(async () => {
    const read = await owner.item.why({ item: 'memo/1' });

    expect(read.verdict.kind).toBe('hold');

    return read;
  });

  expect(why).toStrictEqual({
    version: expect.any(String),
    flow: 'stamp',
    trigger: expect.any(Number),
    reads: ['stamp/1', 'stamp/2'],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    awaits: [],
    wanted: [],
    faults: [
      {
        kind: 'input-refused',
        message:
          'the input of step stamp under stamp/1 was refused: input.text: Invalid input: expected string, received number',
      },
      {
        kind: 'input-refused',
        message:
          'the input of step stamp under stamp/2 was refused: input.text: Invalid input: expected string, received number',
      },
    ],
  });
});

test('it names the reason of the newest return beside a run that waits, in item.why', async () => {
  const ctx = await setupTest();

  ctx.writerStarts.push({ kind: 'refused', cause: 'host-unavailable', reason: 'the clone failed' });

  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'Hi' } });

  const why = await waitFor(async () => {
    const read = await owner.item.why({ item: 'note-1' });

    expect(read.wanted[0]?.returned).toBe('host-unavailable');

    return read;
  });

  expect(why.wanted).toStrictEqual([
    {
      key: 'draft/1',
      state: 'wanted',
      pool: 'all',
      ahead: 0,
      limits: [],
      returned: 'host-unavailable',
    },
  ]);
});

test('it runs a used-up key again after a retry, and records who retried it', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  ctx.stampRuns.push(() => Promise.reject(new Error('the ink ran dry')));

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'memo/1' });

    expect(why.verdict.kind).toBe('hold');
  });

  const retried = await owner.run.retry({ item: 'memo/1', key: 'stamp/1' });

  await waitFor(async () => {
    const item = await owner.item.get({ item: 'memo/1' });

    invariant(!item.live, 'the memo is still open');
  });

  const pulled = await owner.history.pull({ item: 'memo/1' });
  const facts = await ctx.readFacts();

  expect({
    retried,
    entries: pulled.entries.map((entry) => [entry.kind, entry['settled']]),
    retriedBy: facts.find((fact) => fact.type === 'run.retried'),
  }).toStrictEqual({
    retried: { item: 'memo/1', key: 'stamp/1' },
    entries: [
      ['attempt', { kind: 'failed', cause: 'the ink ran dry' }],
      ['retry', undefined],
      ['attempt', { kind: 'done', outcome: 'stamped' }],
    ],
    retriedBy: expect.objectContaining({ key: 'stamp/1', by: 'owner' }),
  });
});

test('it refuses a retry of a key that has attempts left', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  ctx.stampRuns.push(
    (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('stopped'));
        });
      }),
  );

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'memo/1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ key: 'stamp/1', state: 'going' })]);
  });

  const retried = owner.run.retry({ item: 'memo/1', key: 'stamp/1' });

  expect(retried).rejects.toMatchObject({ code: 'key_not_used_up' });
});

test('it stops an attempt going under a cancelled key, and settles it as cancelled', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  ctx.stampRuns.push(
    (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('stopped'));
        });
      }),
  );

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'memo/1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ key: 'stamp/1', state: 'going' })]);
  });

  const cancelled = await owner.run.cancel({ item: 'memo/1', key: 'stamp/1' });

  const settled = await waitFor(async () => {
    const pulled = await owner.history.pull({ item: 'memo/1' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the attempt has not settled');

    return attempt['settled'];
  });

  expect({ cancelled, settled }).toStrictEqual({
    cancelled: { item: 'memo/1', key: 'stamp/1' },
    settled: { kind: 'cancelled' },
  });
});

test('it refuses a cancel under a key that only another item has a run under', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  ctx.stampRuns.push(
    (signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('stopped'));
        });
      }),
  );

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { if (item.fields.text === 'wait') { await tools.messages.next('goAhead'); return kit.end('done'); } const stamped = await steps.stamp.start('stamp/1', { text: item.fields.text }); return kit.end('stamped', stamped.value); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
  await owner.item.file({ type: 'memo', key: 'memo/2', title: 'Wait', fields: { text: 'wait' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'memo/1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ key: 'stamp/1', state: 'going' })]);
  });

  const cancelled = owner.run.cancel({ item: 'memo/2', key: 'stamp/1' });

  expect(cancelled).rejects.toMatchObject({ code: 'run_not_found' });
});

test.each([
  ['item_not_found', 'memo/9', 'stamp/1'],
  ['run_not_found', 'memo/1', 'stamp/9'],
])('it refuses a cancel with %s', async (code, item, key) => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  expect(owner.run.cancel({ item, key })).rejects.toMatchObject({ code });
});

test('it edits and closes an item, then refuses a call on the ended item', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const edited = await owner.item.edit({ item: 'memo/1', title: 'Stamp twice' });
  const closed = await owner.item.close({ item: 'memo/1', reason: 'Nobody needs the memo.' });
  const listed = await owner.item.list({});

  const afterEnd = owner.item.edit({ item: 'memo/1', title: 'Stamp thrice' });

  expect({ edited, closed, listed }).toStrictEqual({
    edited: { item: 'memo/1', changed: ['title'] },
    closed: { item: 'memo/1' },
    listed: { items: [{ item: 'memo/1', type: 'memo', title: 'Stamp twice', live: false }] },
  });

  expect(afterEnd).rejects.toMatchObject({ code: 'item_ended' });
});

test.each([
  ['item.close', (client: Client) => client.item.close({ item: 'memo/1', reason: 'Not needed.' })],
  ['item.edit', (client: Client) => client.item.edit({ item: 'memo/1', title: 'Stamp twice' })],
])(
  'it refuses %s on a live item while no live version loaded after a restart, and writes no fact',
  async (_call, call) => {
    const ctx = await setupTest();
    const first = await ctx.start([]);

    const owner = first.client('owner');

    await owner.versions.put({
      commit: '4be1c0de',
      files: {
        'deployment.js': buildStampDeployment({
          run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
        }),
      },
    });

    await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
    await first.stop();

    ctx.breakSavedVersions();

    const restarted = await ctx.start([]);
    const refusal = await call(restarted.client('owner')).catch((error: unknown) => error);
    const facts = await ctx.readFacts();

    expect(refusal).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(facts.map((fact) => fact.type)).toStrictEqual(['item.filed']);
  },
);

test('it refuses a try while its configuration refuses drafts', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'refused' });

  const tried = server.client('owner').try.file({ draft: 'd_7c1e', from: 'memo/1', at: 'stamp/1' });

  expect(tried).rejects.toMatchObject({ code: 'draft_not_found' });
});

test('it lists no draft while its configuration refuses drafts', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'refused' });
  const drafts = await server.client('owner').draft.list({});

  expect(drafts).toStrictEqual({ drafts: [] });
});

test.each(['refused', 'accepted'] as const)(
  'it refuses every plan as a refused draft, with its configuration %s drafts',
  async (drafts) => {
    const ctx = await setupTest();
    const server = await ctx.start([], undefined, [], { drafts });

    const plan = server
      .client('owner')
      .deployment.plan({ files: { 'deployment.js': buildStampDeployment() }, sample: 0 });

    expect(plan).rejects.toMatchObject({
      code: 'draft_refused',
      message: expect.stringContaining('The server refuses every plan'),
      data: { next: 'boxxy draft put --help' },
    });
  },
);

test('it runs each evaluator after the command prefix its configuration gives', async () => {
  const ctx = await setupTest();

  const received: string[] = [];

  // `env` keeps the environment and the IPC descriptor, then runs the rest of argv.
  const server = await ctx.start([], undefined, [], {
    evaluatorCommandPrefix: (paths) => {
      received.push(paths.runtime);

      return ['/usr/bin/env'];
    },
  });

  const put = await server.client('owner').versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  expect({ put, received }).toStrictEqual({
    put: { hash: expect.stringMatching(/^[0-9a-f]{64}$/u), manifest: expect.any(Object) },
    received: [process.execPath],
  });
});

test('it refuses a version whose check the command prefix keeps from running', async () => {
  const ctx = await setupTest();

  // `false` exits without running the evaluator.
  const server = await ctx.start([], undefined, [], {
    evaluatorCommandPrefix: () => ['/usr/bin/false'],
  });

  const refusal = await server
    .client('owner')
    .versions.put({
      commit: '4be1c0de',
      files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    })
    .catch((error: unknown) => error);

  expect(refusal).toMatchObject({ code: 'version_refused' });
});

test("it lists each caller's own drafts once its configuration accepts drafts", async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'accepted' });

  const put = await server.client('owner').draft.put({
    files: { 'deployment.js': buildStampDeployment() },
  });

  const own = await server.client('owner').draft.list({});
  const other = await server.client('agent-7').draft.list({});

  expect({ put, own, other }).toStrictEqual({
    put: {
      draft: expect.stringMatching(/^d_/u),
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      expiresAt: expect.any(String),
    },
    own: { drafts: [put] },
    other: { drafts: [] },
  });
});

test('it puts a draft from an older client that still sends a base commit, and ignores the commit', async () => {
  const ctx = await setupTest();

  const inputs: unknown[] = [];

  const server = await ctx.start(
    [
      (call, next) => {
        if (call.name === 'draft.put') {
          inputs.push(call.input);
        }

        return next();
      },
    ],
    undefined,
    [],
    { drafts: 'accepted' },
  );

  const files = { 'deployment.js': buildStampDeployment() };
  const olderInput = { files, baseCommit: '4be1c0de' };

  const put = await server.client('owner').draft.put(olderInput);
  const own = await server.client('owner').draft.list({});

  expect({ inputs, put, own }).toStrictEqual({
    inputs: [{ files }],
    put: {
      draft: expect.stringMatching(/^d_/u),
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      expiresAt: expect.any(String),
    },
    own: { drafts: [put] },
  });
});

test('it refuses a draft past the most drafts before it builds the files', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'accepted' });

  const owner = server.client('owner');

  for (const index of Array.from({ length: 20 }, (_, offset) => offset)) {
    await owner.draft.put({
      files: { 'deployment.js': `${buildStampDeployment()}\n// draft ${index}\n` },
    });
  }

  const put = owner.draft.put({
    files: { 'deployment.js': 'module.exports = (' },
  });

  expect(put).rejects.toMatchObject({ code: 'draft_limit_reached' });
});

test("it refuses a try on another caller's draft", async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'accepted' });

  const draft = await server.client('owner').draft.put({
    files: { 'deployment.js': buildStampDeployment() },
  });

  const tried = server
    .client('agent-7')
    .try.file({ draft: draft.draft, type: 'memo', title: 'Stamp', fields: { text: 'hi' } });

  expect(tried).rejects.toMatchObject({ code: 'draft_not_found' });
});

test('it refuses a try that copies an item the store does not hold', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([], undefined, [], { drafts: 'accepted' });

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const draft = await owner.draft.put({
    files: { 'deployment.js': buildStampDeployment() },
  });

  const tried = owner.try.file({ draft: draft.draft, from: 'memo/1', at: 'stamp/1' });

  expect(tried).rejects.toMatchObject({ code: 'item_not_found' });
});

test("it runs a try item on its draft's code with the try's id, then ends the try in each plug-in", async () => {
  const ctx = await setupTest();

  const ended: string[] = [];

  const ending: ServerPlugin = {
    plugin: definePlugin({ name: 'ending' }),
    hosts: {},
    functions: {},
    endTry: (tryID) => {
      ended.push(tryID);

      return Promise.resolve();
    },
  };

  const server = await ctx.start([], undefined, [ending], { drafts: 'accepted' });

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const draft = await owner.draft.put({
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps) => { const stamped = await steps.stamp.start('stamp/1', { text: item.fields.text + '?' }); return kit.end('stamped', stamped.value); }",
      }),
    },
  });

  const filed = await owner.try.file({
    draft: draft.draft,
    type: 'memo',
    title: 'Stamp the memo',
    fields: { text: 'hi' },
  });

  await waitFor(() => {
    invariant(ended.length > 0, 'the try has not ended');
  });

  const pulled = await owner.history.pull({ item: filed.item });

  expect({ filed, tries: ctx.stampTries, value: pulled.entries[0], ended }).toStrictEqual({
    filed: { try: expect.stringMatching(/^t_/u), item: `try/${filed.try}` },
    tries: [{ id: filed.try }],
    value: expect.objectContaining({ version: draft.version, value: { text: 'hi?!' } }),
    ended: [filed.try],
  });
});

test('it calls an endTry that threw again on a later pass, and holds up no other plug-in', async () => {
  const ctx = await setupTest();

  const calls: string[] = [];

  const buildEnding = (name: string, failures: number): ServerPlugin => {
    let left = failures;

    return {
      plugin: definePlugin({ name }),
      hosts: {},
      functions: {},
      endTry: (tryID) => {
        calls.push(`${name} ${tryID}`);

        left -= 1;

        return left >= 0 ? Promise.reject(new Error('GitHub answered 502')) : Promise.resolve();
      },
    };
  };

  const server = await ctx.start(
    [],
    undefined,
    [buildEnding('flaky', 1), buildEnding('steady', 0)],
    { drafts: 'accepted' },
  );

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment() },
  });

  const draft = await owner.draft.put({
    files: { 'deployment.js': buildStampDeployment() },
  });

  const filed = await owner.try.file({
    draft: draft.draft,
    type: 'memo',
    title: 'Stamp the memo',
    fields: { text: 'hi' },
  });

  await waitFor(() => {
    invariant(calls.length === 3, 'the try has not ended in each plug-in');
  });

  expect(calls).toStrictEqual([`flaky ${filed.try}`, `steady ${filed.try}`, `flaky ${filed.try}`]);
});

test('it streams waiting to a watch opened before an item sends a report and awaits a message', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: item.fields.text }); await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  const watch = await owner.item.watch({ awaiting: true });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  const first = await watch.next();

  expect(first).toStrictEqual({
    done: false,
    value: {
      kind: 'waiting',
      item: 'memo/1',
      message: 'goAhead',
      report: { key: 'status/1', name: 'status', value: { text: 'hi' } },
    },
  });
});

test('it streams waiting on connect for an item that already awaits a message', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: item.fields.text }); await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  // An earlier watch sees the wait once a pass has read it, so the later watch connects after.
  const earlier = await owner.item.watch({ awaiting: true });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
  await earlier.next();

  const watch = await owner.item.watch({ awaiting: true });
  const first = await watch.next();

  expect(first).toStrictEqual({
    done: false,
    value: {
      kind: 'waiting',
      item: 'memo/1',
      message: 'goAhead',
      report: { key: 'status/1', name: 'status', value: { text: 'hi' } },
    },
  });
});

test('it streams stopped once the message an item awaits arrives', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  const watch = await owner.item.watch({ awaiting: true });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
  await watch.next();
  await owner.item.send({ item: 'memo/1', message: 'goAhead', value: {} });

  const stopped = await watch.next();

  expect(stopped).toStrictEqual({
    done: false,
    value: { kind: 'stopped', item: 'memo/1', message: 'goAhead' },
  });
});

test('it streams stopped once a person closes an item that awaits a message', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { await tools.messages.next('goAhead'); return kit.end('done'); }",
      }),
    },
  });

  const watch = await owner.item.watch({ awaiting: true });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });
  await watch.next();
  await owner.item.close({ item: 'memo/1', reason: 'Nobody needs the memo.' });

  const stopped = await watch.next();

  expect(stopped).toStrictEqual({
    done: false,
    value: { kind: 'stopped', item: 'memo/1', message: 'goAhead' },
  });
});

test('it streams nothing for an item that never awaits a message', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const owner = server.client('owner');

  await owner.versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildStampDeployment({
        run: "async (item, steps, tools) => { if (item.fields.text === 'wait') { await tools.messages.next('goAhead'); return kit.end('done'); } const stamped = await steps.stamp.start('stamp/1', { text: item.fields.text }); return kit.end('stamped', stamped.value); }",
      }),
    },
  });

  const watch = await owner.item.watch({ awaiting: true });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const got = await owner.item.get({ item: 'memo/1' });

    expect(got.live).toBeFalse();
  });

  await owner.item.file({ type: 'memo', key: 'memo/2', title: 'Wait', fields: { text: 'wait' } });

  const first = await watch.next();

  expect(first).toStrictEqual({
    done: false,
    value: { kind: 'waiting', item: 'memo/2', message: 'goAhead', report: null },
  });
});

test('it refuses a watch that no middleware names a caller for, and records the refusal', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);

  const refusal = await server
    .client(null)
    .item.watch({ awaiting: true })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({ code: 'call_refused', message: 'no caller' });

  expect(facts).toStrictEqual([
    expect.objectContaining({ type: 'call.refused', name: 'item.watch', reason: 'no caller' }),
  ]);
});

test('it ends an open watch when the server stops', async () => {
  const ctx = await setupTest();
  const server = await ctx.start([]);
  const watch = await server.client('owner').item.watch({ awaiting: true });

  const next = watch.next();

  await server.stop();

  const ended = await next;

  expect(ended).toStrictEqual({ done: true, value: undefined });
});

test('it collects the result of an attempt with the schema of the version it started on, after a restart on a newer live version', async () => {
  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);

  const owner = first.client('owner');

  const putA = await owner.versions.put(ctx.buildNoteCommit(false));

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'note-1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ state: 'going' })]);
  });

  const putB = await owner.versions.put(ctx.buildNoteCommit(true));

  await first.stop();

  const restarted = await ctx.start([]);

  const again = restarted.client('owner');

  ctx.finishOutsideWork();

  const settled = await waitFor(async () => {
    const pulled = await again.history.pull({ item: 'note-1' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the attempt has not settled');

    return { version: attempt['version'], settled: attempt['settled'], value: attempt['value'] };
  });

  await again.item.file({ type: 'note', key: 'note-2', title: 'A note', fields: { brief: 'hi' } });

  const next = await waitFor(async () => {
    const pulled = await again.history.pull({ item: 'note-2' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the second attempt has not settled');

    return { version: attempt['version'], value: attempt['value'] };
  });

  // the first version over the second would drop the added outcome, so a check refuses it
  const putOfA = await again.versions
    .put(ctx.buildNoteCommit(false))
    .catch((error: unknown) => error);

  expect({ settled, next, putOfA }).toStrictEqual({
    settled: {
      version: putA.hash,
      settled: { kind: 'done', outcome: 'drafted' },
      value: { text: 'hello' },
    },
    next: { version: putB.hash, value: { text: 'hello', tag: 't' } },
    putOfA: expect.objectContaining({ code: 'version_refused' }),
  });
});

test('it makes the saved live version live again after a restart with no put, and claims work on it', async () => {
  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);
  const put = await first.client('owner').versions.put(ctx.buildNoteCommit(false));

  await first.stop();

  ctx.finishOutsideWork();

  const restarted = await ctx.start([]);

  const owner = restarted.client('owner');

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  const settled = await waitFor(async () => {
    const pulled = await owner.history.pull({ item: 'note-1' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the attempt has not settled');

    return attempt['version'];
  });

  expect(settled).toBe(put.hash);
});

test('it loads the saved versions before any dispatch pass, so a healthy open attempt is never returned at start', async () => {
  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);

  const owner = first.client('owner');

  await owner.versions.put(ctx.buildNoteCommit(false));
  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'note-1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ state: 'going' })]);
  });

  await first.stop();

  const readsAtRestart = ctx.outside.reads;

  ctx.order.reloaded = false;
  ctx.order.readsBeforeReload = 0;

  await ctx.start([]);

  await waitFor(() => {
    expect(ctx.outside.reads).toBeGreaterThan(readsAtRestart + 2);
  });

  const facts = await ctx.readFacts();

  expect({
    readsBeforeReload: ctx.order.readsBeforeReload,
    returned: facts.filter((fact) => fact.type === 'attempt.returned'),
    stops: ctx.outside.stops,
  }).toStrictEqual({ readsBeforeReload: 0, returned: [], stops: [] });
});

test('it returns an attempt whose saved version no longer loads, asks its worker to stop it, and runs the work again on the live version', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);

  const owner = first.client('owner');

  const putA = await owner.versions.put(ctx.buildNoteCommit(false));

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'note-1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ state: 'going' })]);
  });

  const putB = await owner.versions.put(ctx.buildNoteCommit(true));

  await first.stop();

  ctx.breakSavedVersions(putA.hash);

  const restarted = await ctx.start([]);

  const again = restarted.client('owner');

  ctx.finishOutsideWork();

  const settled = await waitFor(async () => {
    const pulled = await again.history.pull({ item: 'note-1' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the work has not run again');

    return { version: attempt['version'], value: attempt['value'] };
  });

  const facts = await ctx.readFacts();

  const returned = facts.filter((fact) => fact.type === 'attempt.returned');
  const lines = stderr.mock.calls.flat().map(String);

  expect({
    settled,
    returned: returned.map((fact) => ({ reason: fact['reason'], version: fact.version })),
    stopped: ctx.outside.stops.length,
    loadLog: lines.filter((line) => line.startsWith('the saved version')),
  }).toStrictEqual({
    settled: { version: putB.hash, value: { text: 'hello', tag: 't' } },
    returned: [{ reason: 'lost', version: putA.hash }],
    stopped: 1,
    loadLog: [expect.stringContaining(putA.hash)],
  });
});

test('it leaves an open attempt alone when the saved live version no longer loads, and starts the server with no live version', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);

  const owner = first.client('owner');

  const put = await owner.versions.put(ctx.buildNoteCommit(false));

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'note-1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ state: 'going' })]);
  });

  await first.stop();

  ctx.breakSavedVersions(put.hash);

  const readsAtRestart = ctx.outside.reads;

  const restarted = await ctx.start([]);

  const filed = await restarted
    .client('owner')
    .item.file({ type: 'note', key: 'note-2', title: 'A note', fields: { brief: 'hi' } })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect({
    filed,
    reads: ctx.outside.reads - readsAtRestart,
    returned: facts.filter((fact) => fact.type === 'attempt.returned'),
    saved: ctx.readSavedHashes(),
  }).toStrictEqual({
    filed: expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }),
    reads: 0,
    returned: [],
    saved: [put.hash],
  });
});

test('it removes at start each saved version that is neither live nor the version of an open attempt', async () => {
  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const first = await ctx.start([]);

  const owner = first.client('owner');

  const putA = await owner.versions.put(ctx.buildNoteCommit(false));

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  await waitFor(async () => {
    const why = await owner.item.why({ item: 'note-1' });

    expect(why.wanted).toStrictEqual([expect.objectContaining({ state: 'going' })]);
  });

  const putB = await owner.versions.put(ctx.buildNoteCommit(true));

  const commitC = ctx.buildNoteCommit(true);

  const putC = await owner.versions.put({
    ...commitC,
    files: { ...commitC.files, 'prompts/draft.md': 'Draft the note in one line.' },
  });

  const savedBefore = ctx.readSavedHashes();

  await first.stop();
  await ctx.start([]);

  expect({ savedBefore, savedAfter: ctx.readSavedHashes() }).toStrictEqual({
    savedBefore: [putA.hash, putB.hash, putC.hash].toSorted(),
    savedAfter: [putA.hash, putC.hash].toSorted(),
  });
});

test('it keeps the version of a fact that a hosted reporter has yet to be offered, and offers it after a restart', async () => {
  const ctx = await setupTest();

  ctx.reporterDown.value = true;

  const first = await ctx.start([]);

  const owner = first.client('owner');

  const sendReport =
    "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: item.fields.text }); await tools.messages.next('goAhead'); return kit.end('done'); }";

  const putA = await owner.versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildStampDeployment({ run: sendReport }) },
  });

  await owner.item.file({ type: 'memo', key: 'memo/1', title: 'Stamp', fields: { text: 'hi' } });

  await waitFor(async () => {
    const facts = await ctx.readFacts();

    expect(facts.some((fact) => fact.type === 'report.sent')).toBe(true);
  });

  const putB = await owner.versions.put({
    commit: '5cd2e0ef',
    files: {
      'deployment.js': buildStampDeployment({ run: sendReport.replace('done', 'finished') }),
    },
  });

  await first.stop();

  ctx.reporterDown.value = false;

  await ctx.start([]);

  await waitFor(() => {
    expect(ctx.deliveries).toHaveLength(1);
  });

  expect({
    saved: ctx.readSavedHashes(),
    delivered: ctx.deliveries.map((each) => each.kind),
  }).toStrictEqual({
    saved: [putA.hash, putB.hash].toSorted(),
    delivered: ['report'],
  });
});

test('it fails a put whose save fails, and keeps the live version where it was', async () => {
  const ctx = await setupTest();

  ctx.hostOutsideWriter();

  const server = await ctx.start([]);

  const owner = server.client('owner');

  const putA = await owner.versions.put(ctx.buildNoteCommit(false));

  ctx.order.failWrites = true;

  const refused = await owner.versions
    .put(ctx.buildNoteCommit(true))
    .catch((error: unknown) => error);

  ctx.order.failWrites = false;

  ctx.finishOutsideWork();

  await owner.item.file({ type: 'note', key: 'note-1', title: 'A note', fields: { brief: 'hi' } });

  const version = await waitFor(async () => {
    const pulled = await owner.history.pull({ item: 'note-1' });

    const attempt = pulled.entries.find((entry) => entry.kind === 'attempt');

    invariant(attempt, 'the attempt has not settled');

    return attempt['version'];
  });

  // the first version over the widened one would drop an outcome, which a check refuses
  const again = await owner.versions.put(ctx.buildNoteCommit(false));

  expect({ refused, version, again: again.hash }).toStrictEqual({
    refused: expect.objectContaining({ code: 'INTERNAL_SERVER_ERROR' }),
    version: putA.hash,
    again: putA.hash,
  });
});
