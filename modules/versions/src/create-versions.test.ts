import { expect, test } from 'bun:test';
import type {
  EvaluatorHost,
  EvaluatorLoad,
  EvaluatorReply,
  EvaluatorRequest,
  SavedVersion,
} from '@boxxy/engine';
import { definePlugin, defineWorker } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createVersions } from './create-versions.ts';
import { buildNoteDeployment } from './test-utils/build-note-deployment.ts';
import { buildSourceBundler } from './test-utils/build-source-bundler.ts';
import { buildSourceFiles } from './test-utils/build-source-files.ts';
import { createInProcessHost } from './test-utils/create-in-process-host.ts';

function setupTest() {
  const inProcessHost = createInProcessHost();

  // the versions the server saved, and whether the next save fails
  const saved: SavedVersion[] = [];
  let isSaveFailing = false;

  const writeLive = (version: SavedVersion): Promise<void> => {
    if (isSaveFailing) {
      return Promise.reject(new Error('the store is full'));
    }

    saved.push(version);

    return Promise.resolve();
  };

  // true once every later evaluate, route and order request is answered as timed out
  let isTimingOut = false;

  const host = {
    ...inProcessHost,
    start: (load: EvaluatorLoad) => {
      const process = inProcessHost.start(load);

      return {
        stop: process.stop,
        request: (request: EvaluatorRequest) =>
          isTimingOut && ['evaluate', 'route', 'order'].includes(request.kind)
            ? Promise.resolve({ kind: 'timed-out', limitMs: 100 } satisfies EvaluatorReply)
            : process.request(request),
      };
    },
  } satisfies EvaluatorHost;

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: ['notify'],
      events: [],
    },
    judges: [],
    acceptsDrafts: false,
    writeLive,
  });

  // the same, on a server whose configuration accepts drafts
  const accepting = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: ['notify'],
      events: [],
    },
    judges: [],
    acceptsDrafts: true,
    writeLive,
  });

  // puts a live version whose one source `note-source` files with `file` as its source text, on a
  // server that feeds `note-reported`, and gives that version and a call to fire the source
  const putSourced = async (file: string, sourcedHost: EvaluatorHost = inProcessHost) => {
    const sourced = createVersions({
      bundler: buildSourceBundler(),
      host: sourcedHost,
      installed: {
        workers: ['writer'],
        functions: [],
        processes: [],
        reporters: [],
        events: ['note-reported'],
      },
      judges: [],
      acceptsDrafts: false,
      writeLive,
    });

    const put = await sourced.put({
      commit: '4be1c0de',
      files: buildSourceFiles({
        'deployment.js': buildNoteDeployment({ sources: [{ name: 'note-source', file }] }),
        'prompts/draft.md': 'Draft the note.',
      }),
    });

    invariant(put.ok, 'the put was refused');

    return {
      put: put.value,
      fire: (payload: unknown, live: readonly string[] = []) =>
        sourced.fire({
          version: put.value.hash,
          source: 'note-source',
          at: '2026-12-19T10:00:00.000Z',
          payload,
          live,
        }),
    };
  };

  return {
    host,
    saved,
    writeLive,
    versions,
    accepting,
    putSourced,

    // an outcome added beside `drafted`, which a put of the version without it would drop
    widenedOutcomes: '{ drafted: z.object({ text: z.string() }), other: z.object({}) }',

    buildFiles: (options: Parameters<typeof buildNoteDeployment>[0] = {}) =>
      buildSourceFiles({
        'deployment.js': buildNoteDeployment(options),
        'prompts/draft.md': 'Draft the note.',
      }),

    // whether each later save rejects
    failSaves: (isFailing: boolean) => {
      isSaveFailing = isFailing;
    },

    // the server's versions after it started again, with nothing in memory
    restart: () => ({
      versions: createVersions({
        bundler: buildSourceBundler(),
        host,
        installed: {
          workers: ['writer'],
          functions: [],
          processes: [],
          reporters: ['notify'],
          events: [],
        },
        judges: [],
        acceptsDrafts: false,
        writeLive,
      }),
    }),

    // from now on, the host answers each evaluate, route and order request as timed out at 100 ms
    timeOutRequests: () => {
      isTimingOut = true;
    },
  };
}

test('it returns the hash and manifest of a commit that builds and passes the check', async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment(),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  expect(put).toStrictEqual({
    ok: true,
    value: {
      hash: expect.stringMatching(/^[0-9a-f]{64}$/u),
      manifest: {
        itemTypes: [{ name: 'note', flow: 'write', fields: expect.any(Object) }],
        recipes: [
          {
            name: 'draft-v1',
            step: 'draft',
            worker: 'writer',
            runs: null,
            canContinue: false,
            settings: { prompt: 'prompts/draft.md' },
            attempts: 2,
            returnedMax: 10,
            again: [],
            timeoutMinutes: null,
          },
        ],
        reporters: [],
        limits: [{ name: 'drafts', max: 2, counts: { worker: ['writer'] } }],
        pools: [{ name: 'all', takes: { step: ['draft'] } }],
        sources: [],
        pluginSettings: {},
        contracts: {
          steps: {
            draft: { input: expect.any(Object), outcomes: { drafted: expect.any(Object) } },
          },
          receives: { write: { nudge: expect.any(Object) } },
        },
        startOutcomes: { draft: { drafted: expect.any(Object) } },
        messageInputSchemas: { write: { nudge: expect.any(Object) } },
      },
      files: new Map([['prompts/draft.md', 'Draft the note.']]),
      deploymentFiles: [{ recipe: 'draft-v1', path: 'prompts/draft.md' }],
    },
  });
});

test('it marks a recipe whose worker can continue a session in the manifest', async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({ canContinue: true }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.recipes.map((recipe) => recipe.canContinue)).toStrictEqual([true]);
});

test("it keeps each plug-in's settings in the manifest as the plug-in's schema parsed them", async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({
      pluginSettings: "z.object({ tone: z.string().default('plain') })",
    }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.pluginSettings).toStrictEqual({ writing: { tone: 'plain' } });
});

test("it keeps each step's outcome schemas for a start in JSON Schema draft-07", async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({
      outcomes: '{ paired: z.object({ pair: z.tuple([z.string(), z.number()]) }) }',
    }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.startOutcomes).toStrictEqual({
    draft: {
      paired: {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: {
          pair: {
            type: 'array',
            items: [{ type: 'string' }, { type: 'number' }],
            additionalItems: false,
            minItems: 2,
            maxItems: 2,
          },
        },
        required: ['pair'],
        additionalProperties: false,
      },
    },
  });
});

test("it keeps each flow's message schemas as the sender writes the value, a defaulted field optional", async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({
      receives: "{ nudge: z.object({ note: z.string(), tone: z.string().default('plain') }) }",
    }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.messageInputSchemas).toStrictEqual({
    write: {
      nudge: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: { note: { type: 'string' }, tone: { default: 'plain', type: 'string' } },
        required: ['note'],
      },
    },
  });
});

test('it closes the root of the fields JSON Schema of an item type whose schema drops unknown keys', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.itemTypes).toStrictEqual([
    {
      name: 'note',
      flow: 'write',
      fields: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: { brief: { type: 'string' } },
        required: ['brief'],
        additionalProperties: false,
      },
    },
  ]);
});

test('it keeps the settings of each reporter binding in the manifest', async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({ reports: true }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.reporters).toStrictEqual([
    { flow: 'write', report: 'status', reporter: 'notify', settings: {} },
  ]);
});

test('it gives the same hash to the same files put twice', async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment(),
    'prompts/draft.md': 'Draft the note.',
  });

  const first = await ctx.versions.put({ commit: '4be1c0de', files });
  const second = await ctx.versions.put({ commit: '9a7f3e21', files });

  invariant(first.ok && second.ok, 'a put was refused');

  expect(second.value.hash).toBe(first.value.hash);
});

test('it gives another hash when only a deployment file changes', async () => {
  const ctx = setupTest();

  const first = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  const second = await ctx.versions.put({
    commit: '9a7f3e21',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note in one line.',
    }),
  });

  invariant(first.ok && second.ok, 'a put was refused');

  expect(second.value.hash).not.toBe(first.value.hash);
});

test('it finds a version it keeps by its hash', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  expect(ctx.versions.find(put.value.hash)).toStrictEqual(put.value);
});

test('it finds no version under a hash it never kept', () => {
  const ctx = setupTest();

  expect(ctx.versions.find('0'.repeat(64))).toBeNull();
});

test('it returns the kit faults of a deployment that fails the check, and stops its evaluator', async () => {
  const ctx = setupTest();

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host: ctx.host,
    installed: { workers: [], functions: [], processes: [], reporters: [], events: [] },
    judges: [],
    acceptsDrafts: false,
    writeLive: ctx.writeLive,
  });

  const put = await versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect({ put, stopped: ctx.host.stoppedCount() }).toStrictEqual({
    put: { ok: false, failure: [{ kind: 'unknown-worker', recipe: 'draft-v1', worker: 'writer' }] },
    stopped: 1,
  });
});

test('it returns the refusal of the plug-in that hosts a recipe worker, and keeps nothing', async () => {
  const ctx = setupTest();
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host: ctx.host,
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
    judges: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        refuseRecipe: (recipe) => `${recipe.worker} writes no ${recipe.step}`,
      },
    ],
    acceptsDrafts: false,
    writeLive: ctx.writeLive,
  });

  const put = await versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect({ put, stopped: ctx.host.stoppedCount() }).toStrictEqual({
    put: {
      ok: false,
      failure: [{ kind: 'recipe-refused', recipe: 'draft-v1', reason: 'writer writes no draft' }],
    },
    stopped: 1,
  });
});

test('it refuses a draft before it builds anything', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: null,
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect({ put, loads: ctx.host.loads }).toStrictEqual({
    put: { ok: false, failure: [{ kind: 'drafts-unavailable' }] },
    loads: [],
  });
});

test('it keeps a draft once drafts are accepted, and never makes it live', async () => {
  const ctx = setupTest();

  const draft = await ctx.accepting.put({
    commit: null,
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        outcomes: '{ drafted: z.object({ text: z.number() }) }',
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(draft.ok, 'the draft put failed');

  const commit = await ctx.accepting.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect({ found: ctx.accepting.find(draft.value.hash), commit: commit.ok }).toStrictEqual({
    found: draft.value,
    commit: true,
  });
});

test('it checks a draft against the contracts of the live version', async () => {
  const ctx = setupTest();

  await ctx.accepting.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  const draft = await ctx.accepting.put({
    commit: null,
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        outcomes: '{ drafted: z.object({ text: z.number() }) }',
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect(draft).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'outcome-narrowed', step: 'draft', outcome: 'drafted', path: expect.any(String) },
    ],
  });
});

test('it returns the build messages of source that fails to bundle', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({ 'prompts/draft.md': 'Draft the note.' }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'build-failed', messages: ['the source has no deployment.js'] }],
  });
});

test('it returns a build failure for a bundle that throws while it loads', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({ preamble: "throw new Error('no config');" }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'build-failed', messages: ['no config'] }],
  });
});

test('it returns a build failure for a bundle that does not compile', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({ 'deployment.js': 'module.exports = {' }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'build-failed', messages: [expect.any(String)] }],
  });
});

test('it gives the message alone of a plug-in settings schema that throws in the bundle', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        pluginSettings: "z.object({}).refine(() => { throw new Error('no tone'); })",
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'invalid-settings', plugin: 'writing', issues: ['no tone'] }],
  });
});

test('it faults each deployment file the source lacks', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({ 'deployment.js': buildNoteDeployment() }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'missing-deployment-file', recipe: 'draft-v1', path: 'prompts/draft.md' }],
  });
});

test('it reads a deployment folder as each file under it', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({ prompt: 'prompts' }),
      'prompts/draft.md': 'Draft the note.',
      'prompts/tone.md': 'Keep it short.',
      'prompts-old/draft.md': 'Write a long note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  expect(put.value.files).toStrictEqual(
    new Map([
      ['prompts/draft.md', 'Draft the note.'],
      ['prompts/tone.md', 'Keep it short.'],
    ]),
  );
});

test('it checks a commit against the contracts of the live version', async () => {
  const ctx = setupTest();

  await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  const put = await ctx.versions.put({
    commit: '9a7f3e21',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        outcomes: '{ drafted: z.object({ text: z.number() }) }',
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'outcome-narrowed', step: 'draft', outcome: 'drafted', path: expect.any(String) },
    ],
  });
});

test('it checks a commit put while another is checked against the version that one makes live', async () => {
  const ctx = setupTest();

  const firstFiles = buildSourceFiles({
    'deployment.js': buildNoteDeployment(),
    'prompts/draft.md': 'Draft the note.',
  });

  const secondFiles = buildSourceFiles({
    'deployment.js': buildNoteDeployment({
      outcomes: '{ drafted: z.object({ text: z.string(), extra: z.string() }) }',
    }),
    'prompts/draft.md': 'Draft the note.',
  });

  const [first, second] = await Promise.all([
    ctx.versions.put({ commit: '4be1c0de', files: firstFiles }),
    ctx.versions.put({ commit: '9a7f3e21', files: secondFiles }),
  ]);

  expect([first.ok, second]).toStrictEqual([
    true,
    {
      ok: false,
      failure: [
        { kind: 'outcome-field-required', step: 'draft', outcome: 'drafted', path: 'extra' },
      ],
    },
  ]);
});

test('it evaluates an item on its version, with the history it is given', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const history: HistoryEntry[] = [
    {
      kind: 'attempt',
      sequence: 1,
      key: 'draft/1',
      step: 'draft',
      recipe: 'draft-v1',
      version: put.value.hash,
      attemptId: 'attempt-1',
      attempt: 1,
      input: { brief: 'Say hello' },
      settled: { kind: 'done', outcome: 'drafted' },
      value: { text: 'Hello.' },
    },
  ];

  const evaluation = await ctx.versions.evaluate({
    version: put.value.hash,
    flow: 'write',
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: '',
      fields: { brief: 'Say hello' },
    },
    history,
    going: [],
    returned: {},
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'drafted' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
    itemFields: null,
  });
});

test('it gives the same evaluation twice to a flow that counts in a module-level value', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        preamble: 'let evaluations = 0;',
        run: "async () => { evaluations += 1; return kit.hold('evaluation ' + evaluations); }",
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const request = {
    version: put.value.hash,
    flow: 'write',
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: '',
      fields: { brief: 'Say hello' },
    },
    history: [],
    going: [],
    returned: {},
  };

  await ctx.versions.evaluate(request);

  const evaluation = await ctx.versions.evaluate(request);

  expect(evaluation.verdict).toStrictEqual({ kind: 'hold', reason: 'evaluation 1', key: null });
});

test.each([
  ['Date', 'async () => kit.hold(String(Date.now()))', 'Date is not defined'],
  ['Math.random', 'async () => kit.hold(String(Math.random()))', 'Math.random is not a function'],
  ['setTimeout', 'async () => { setTimeout(() => {}, 1); }', 'setTimeout is not defined'],
  ['fetch', "async () => { await fetch('https://example.com'); }", 'fetch is not defined'],
  [
    'performance.now',
    'async () => kit.hold(String(performance.now()))',
    'performance is not defined',
  ],
])('it faults a flow that reaches for %s', async (_global, run, message) => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({ run }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const evaluation = await ctx.versions.evaluate({
    version: put.value.hash,
    flow: 'write',
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: '',
      fields: { brief: 'Say hello' },
    },
    history: [],
    going: [],
    returned: {},
  });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'threw', message: expect.stringContaining(message) },
  ]);
});

test('it gives the message of an error a flow throws', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({ run: "async () => { throw new Error('no brief'); }" }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const evaluation = await ctx.versions.evaluate({
    version: put.value.hash,
    flow: 'write',
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: '',
      fields: { brief: 'Say hello' },
    },
    history: [],
    going: [],
    returned: {},
  });

  expect(evaluation.faults).toStrictEqual([{ kind: 'threw', message: 'no brief' }]);
});

test('it faults an evaluation of a flow the version lacks', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const evaluation = await ctx.versions.evaluate({
    version: put.value.hash,
    flow: 'review',
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: '',
      fields: { brief: 'Say hello' },
    },
    history: [],
    going: [],
    returned: {},
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'threw', message: 'the version has no flow review' }],
    itemFields: null,
  });
});

test.each([
  [
    'an outcome',
    { kind: 'outcome', step: 'draft', outcome: 'drafted', value: { text: 'Hello.' } },
    { ok: true, value: { text: 'Hello.' } },
  ],
  [
    'a refused outcome',
    { kind: 'outcome', step: 'draft', outcome: 'drafted', value: { text: 3 } },
    { ok: false, failure: ['value.text: Invalid input: expected string, received number'] },
  ],
  [
    'an unknown outcome',
    { kind: 'outcome', step: 'draft', outcome: 'skipped', value: {} },
    { ok: false, failure: ['the version has no outcome skipped of step draft'] },
  ],
  [
    'the settings',
    { kind: 'settings', recipe: 'draft-v1', value: { prompt: 'prompts/draft.md' } },
    { ok: true, value: { prompt: 'prompts/draft.md' } },
  ],
  [
    'the fields',
    { kind: 'fields', itemType: 'note', value: { brief: 'Say hello' } },
    { ok: true, value: { brief: 'Say hello' } },
  ],
  [
    'fields with a key the item type would drop',
    { kind: 'fields', itemType: 'note', value: { brief: 'Say hello', title: 'A note' } },
    {
      ok: false,
      failure: ['fields.title: the item type has no field title; pass title beside fields'],
    },
  ],
  [
    'a message',
    { kind: 'message', flow: 'write', message: 'nudge', value: { note: 'Shorter.' } },
    { ok: true, value: { note: 'Shorter.' } },
  ],
] as const)('it parses %s with the version schema', async (_name, parsed, expected) => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const result = await ctx.versions.parse({ version: put.value.hash, ...parsed });

  expect(result).toStrictEqual(expected);
});

test.each([
  [
    'the flow of its item type',
    { type: 'note', fields: { brief: 'Say hello' } },
    true,
    { ok: true, value: { flow: 'write' } },
  ],
  [
    'fields-refused for a key its schema would drop, on a new filing',
    { type: 'note', fields: { brief: 'Say hello', owner: 'ops' } },
    true,
    {
      ok: false,
      failure: {
        kind: 'fields-refused',
        issues: ['fields.owner: the item type has no field owner'],
      },
    },
  ],
  [
    'the flow of its item type for a key its schema would drop, on a copy or a child filing',
    { type: 'note', fields: { brief: 'Say hello', owner: 'ops' } },
    false,
    { ok: true, value: { flow: 'write' } },
  ],
  [
    'fields-refused for fields its schema refuses',
    { type: 'note', fields: { brief: 3 } },
    true,
    {
      ok: false,
      failure: {
        kind: 'fields-refused',
        issues: ['fields.brief: Invalid input: expected string, received number'],
      },
    },
  ],
  [
    'threw for an item type the version lacks',
    { type: 'bug', fields: { brief: 'Say hello' } },
    true,
    { ok: false, failure: { kind: 'threw', message: 'the version has no item type bug' } },
  ],
] as const)('it routes an item to %s', async (_name, filed, refuseUnknownFields, expected) => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const routed = await ctx.versions.route({
    version: put.value.hash,
    item: { key: 'note-1', title: 'A note', body: '', ...filed },
    refuseUnknownFields,
  });

  expect(routed).toStrictEqual(expected);
});

test('it orders each run with the pool of the version that takes it', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  const ordered = await ctx.versions.order({
    version: put.value.hash,
    runs: [
      {
        fields: { step: 'draft' },
        view: { item: {}, step: 'draft', recipe: 'draft-v1', wantedAt: 2000, filedAt: 500 },
      },
      {
        fields: { step: 'review' },
        view: { item: {}, step: 'review', recipe: 'review-v1', wantedAt: 3000, filedAt: 500 },
      },
    ],
  });

  expect(ordered).toStrictEqual({
    ok: true,
    value: [
      { pool: 'all', sortKey: [2000] },
      { pool: null, sortKey: null },
    ],
  });
});

test('it names the request in the fault of each evaluate, route and order that times out', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment(),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  invariant(put.ok, 'the put was refused');

  ctx.timeOutRequests();

  const evaluation = await ctx.versions.evaluate({
    version: put.value.hash,
    flow: 'write',
    item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'Hi' } },
    history: [],
    going: [],
    returned: {},
  });

  const routed = await ctx.versions.route({
    version: put.value.hash,
    item: { key: 'note-1', type: 'note', title: 'A note', body: '', fields: { brief: 'Hi' } },
    refuseUnknownFields: true,
  });

  const ordered = await ctx.versions.order({
    version: put.value.hash,
    runs: [
      {
        fields: { step: 'draft' },
        view: { item: {}, step: 'draft', recipe: 'draft-v1', wantedAt: 2000, filedAt: 500 },
      },
    ],
  });

  expect({ faults: evaluation.faults, routed, ordered }).toStrictEqual({
    faults: [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }],
    routed: { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    ordered: { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'order' } },
  });
});

test('it lists each source with its event in the manifest of a version', async () => {
  const setup = setupTest();

  const sourced = await setup.putSourced('() => []');

  expect(sourced.put.manifest.sources).toStrictEqual([
    { name: 'note-source', event: 'note-reported' },
  ]);
});

test('it refuses a put whose source waits on an event that no plug-in feeds', async () => {
  const versions = createVersions({
    bundler: buildSourceBundler(),
    host: createInProcessHost(),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
    judges: [],
    acceptsDrafts: false,
    writeLive: () => Promise.resolve(),
  });

  const put = await versions.put({
    commit: '4be1c0de',
    files: buildSourceFiles({
      'deployment.js': buildNoteDeployment({
        sources: [{ name: 'note-source', file: '() => []' }],
      }),
      'prompts/draft.md': 'Draft the note.',
    }),
  });

  expect(put).toStrictEqual({
    ok: false,
    failure: [{ kind: 'source-never-fires', source: 'note-source', event: 'note-reported' }],
  });
});

test('it returns the filings of a source that gets the parsed payload, the time and its live keys', async () => {
  const setup = setupTest();

  const sourced = await setup.putSourced(
    '(fired) => [{ key: "note/" + fired.payload.brief + "/" + fired.at + "/" + fired.live.join("+"), type: "note", title: "A note", fields: { brief: fired.payload.brief } }]',
  );

  const fired = await sourced.fire({ brief: 'Hi' }, ['note/a', 'note/b']);

  expect(fired).toStrictEqual({
    ok: true,
    value: [
      {
        key: 'note/Hi/2026-12-19T10:00:00.000Z/note/a+note/b',
        type: 'note',
        title: 'A note',
        fields: { brief: 'Hi' },
      },
    ],
  });
});

test('it faults a payload that fails the schema of the event as payload-refused', async () => {
  const setup = setupTest();

  const sourced = await setup.putSourced('() => []');
  const fired = await sourced.fire({ brief: 3 });

  expect(fired).toStrictEqual({
    ok: false,
    failure: {
      kind: 'payload-refused',
      source: 'note-source',
      issues: ['brief: Invalid input: expected string, received number'],
    },
  });
});

test('it faults a source that throws as threw', async () => {
  const setup = setupTest();

  const sourced = await setup.putSourced('() => { throw new Error("the press broke"); }');
  const fired = await sourced.fire({ brief: 'Hi' });

  expect(fired).toStrictEqual({
    ok: false,
    failure: { kind: 'threw', message: 'the press broke' },
  });
});

test.each([
  ['a value that is no list', '() => "none"'],
  ['a filing with no type', '() => [{ key: "note/1", title: "A note", fields: {} }]'],
  ['a promise', 'async () => []'],
])('it faults a source that returns %s as threw', async (_name, file) => {
  const setup = setupTest();

  const sourced = await setup.putSourced(file);
  const fired = await sourced.fire({ brief: 'Hi' });

  expect(fired).toMatchObject({
    ok: false,
    failure: { kind: 'threw', message: expect.stringContaining('returned no list of filings') },
  });
});

test('it faults a fire that passes the limit as timed-out', async () => {
  const setup = setupTest();
  const inProcessHost = createInProcessHost();

  const sourced = await setup.putSourced('() => []', {
    start: (load) => {
      const process = inProcessHost.start(load);

      return {
        stop: process.stop,
        request: (request) =>
          request.kind === 'fire'
            ? Promise.resolve({ kind: 'timed-out', limitMs: 100 })
            : process.request(request),
      };
    },
  });

  const fired = await sourced.fire({ brief: 'Hi' });

  expect(fired).toStrictEqual({
    ok: false,
    failure: { kind: 'timed-out', limitMs: 100, request: 'fire' },
  });
});

test('it faults a fire that a lost evaluator answers as evaluator-lost', async () => {
  const setup = setupTest();
  const inProcessHost = createInProcessHost();

  const sourced = await setup.putSourced('() => []', {
    start: (load) => {
      const process = inProcessHost.start(load);

      return {
        stop: process.stop,
        request: (request) =>
          request.kind === 'fire'
            ? Promise.resolve({ kind: 'load-failed', message: 'the evaluator exited with code 1' })
            : process.request(request),
      };
    },
  });

  const fired = await sourced.fire({ brief: 'Hi' });

  expect(fired).toStrictEqual({
    ok: false,
    failure: { kind: 'evaluator-lost', message: 'the evaluator exited with code 1' },
  });
});

test('it saves the bundle and the files of a commit before it makes the version live', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  expect(ctx.saved).toStrictEqual([
    {
      hash: put.value.hash,
      bundle: new TextEncoder().encode(buildNoteDeployment()),
      files: new Map([['prompts/draft.md', 'Draft the note.']]),
    },
  ]);
});

test('it saves no draft', async () => {
  const ctx = setupTest();

  await ctx.accepting.put({ commit: null, files: ctx.buildFiles() });

  expect(ctx.saved).toStrictEqual([]);
});

test('it saves a draft version when a commit puts the same files', async () => {
  const ctx = setupTest();

  const draft = await ctx.accepting.put({ commit: null, files: ctx.buildFiles() });

  await ctx.accepting.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(draft.ok, 'the draft put was refused');

  expect(ctx.saved).toStrictEqual([
    {
      hash: draft.value.hash,
      bundle: new TextEncoder().encode(buildNoteDeployment()),
      files: new Map([['prompts/draft.md', 'Draft the note.']]),
    },
  ]);
});

test('it fails a put whose save fails, and keeps the live version the put would have replaced', async () => {
  const ctx = setupTest();

  await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  ctx.failSaves(true);

  const widened = ctx.versions.put({
    commit: '9a7f3e21',
    files: ctx.buildFiles({ outcomes: ctx.widenedOutcomes }),
  });

  const failure = await widened.catch((error: unknown) => error);

  expect(failure).toStrictEqual(new Error('the store is full'));

  ctx.failSaves(false);

  // a put of the first version over the widened one would drop an outcome, which a check refuses
  const again = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  expect({
    again: again.ok,
    saved: ctx.saved.length,
    stopped: ctx.host.stoppedCount(),
  }).toStrictEqual({
    again: true,
    saved: 2,
    stopped: 2,
  });
});

test('it loads a saved version under its saved hash and files, and makes the live one live', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  const restarted = ctx.restart();

  const reloaded = await restarted.versions.reload({ saved: ctx.saved, liveHash: put.value.hash });

  const putHash = put.value.hash;
  const found = restarted.versions.find(putHash);

  expect({ reloaded, found }).toStrictEqual({
    reloaded: { live: put.value, failures: [] },
    found: put.value,
  });
});

test('it keeps a reloaded version under the hash it was saved with', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  const restarted = ctx.restart();

  await restarted.versions.reload({
    saved: [
      {
        hash: 'saved-before-an-upgrade',
        bundle: new TextEncoder().encode(buildNoteDeployment()),
        files: new Map(),
      },
    ],
    liveHash: null,
  });

  expect(restarted.versions.find('saved-before-an-upgrade')).toStrictEqual({
    ...put.value,
    hash: 'saved-before-an-upgrade',
    files: new Map(),
  });
});

test('it checks the next put against the contracts of the reloaded live version', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  const restarted = ctx.restart();

  await restarted.versions.reload({ saved: ctx.saved, liveHash: put.value.hash });

  const narrowed = await restarted.versions.put({
    commit: '9a7f3e21',
    files: ctx.buildFiles({ outcomes: '{ drafted: z.object({ text: z.number() }) }' }),
  });

  expect(narrowed).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'outcome-narrowed', step: 'draft', outcome: 'drafted', path: expect.any(String) },
    ],
  });
});

test('it loads an older version beside a newer live one that a put of the older would be refused for', async () => {
  const ctx = setupTest();

  const older = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  const newer = await ctx.versions.put({
    commit: '9a7f3e21',
    files: ctx.buildFiles({ outcomes: ctx.widenedOutcomes }),
  });

  invariant(older.ok && newer.ok, 'a put was refused');

  const restarted = ctx.restart();

  const reloaded = await restarted.versions.reload({
    saved: ctx.saved,
    liveHash: newer.value.hash,
  });

  const putOfOlder = await ctx.versions.put({ commit: '5d2e8a10', files: ctx.buildFiles() });

  const olderHash = older.value.hash;
  const foundOlder = restarted.versions.find(olderHash);

  expect({
    putOfOlder: putOfOlder.ok,
    live: reloaded.live?.hash,
    failures: reloaded.failures,
    older: foundOlder?.hash,
  }).toStrictEqual({
    putOfOlder: false,
    live: newer.value.hash,
    failures: [],
    older: older.value.hash,
  });
});

test('it reports a saved version that does not load, and keeps the others', async () => {
  const ctx = setupTest();

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  const restarted = ctx.restart();

  const reloaded = await restarted.versions.reload({
    saved: [
      {
        hash: 'broken',
        bundle: new TextEncoder().encode('throw new Error("gone")'),
        files: new Map(),
      },
      ...ctx.saved,
    ],
    liveHash: 'broken',
  });

  const foundBroken = restarted.versions.find('broken');
  const putHash = put.value.hash;
  const foundOther = restarted.versions.find(putHash);

  expect({
    live: reloaded.live,
    failures: reloaded.failures,
    broken: foundBroken,
    other: foundOther?.hash,
  }).toStrictEqual({
    live: null,
    failures: [{ hash: 'broken', reason: expect.stringContaining('gone') }],
    broken: null,
    other: put.value.hash,
  });
});

test('it refuses to reload a saved version whose recipe a plug-in judge refuses', async () => {
  const ctx = setupTest();
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });

  const put = await ctx.versions.put({ commit: '4be1c0de', files: ctx.buildFiles() });

  invariant(put.ok, 'the put was refused');

  const restarted = createVersions({
    bundler: buildSourceBundler(),
    host: ctx.host,
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: ['notify'],
      events: [],
    },
    judges: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        refuseRecipe: () => 'writer writes no draft',
      },
    ],
    acceptsDrafts: false,
    writeLive: ctx.writeLive,
  });

  const reloaded = await restarted.reload({ saved: ctx.saved, liveHash: put.value.hash });

  expect({ live: reloaded.live, failures: reloaded.failures }).toStrictEqual({
    live: null,
    failures: [{ hash: put.value.hash, reason: expect.stringContaining('writer writes no draft') }],
  });
});
