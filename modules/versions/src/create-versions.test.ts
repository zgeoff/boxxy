import { expect, test } from 'bun:test';
import type { JsonSchema } from '@boxxy/kit';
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
  const host = createInProcessHost();

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: { workers: ['writer'], functions: [], processes: [], reporters: ['notify'] },
    judges: [],
    acceptsDrafts: false,
  });

  // the same, on a server whose configuration accepts drafts
  const accepting = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: { workers: ['writer'], functions: [], processes: [], reporters: ['notify'] },
    judges: [],
    acceptsDrafts: true,
  });

  return { host, versions, accepting };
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
        pluginSettings: {},
        contracts: {
          steps: {
            draft: { input: expect.any(Object), outcomes: { drafted: expect.any(Object) } },
          },
          receives: { write: { nudge: expect.any(Object) } },
        },
        startOutcomes: { draft: { drafted: expect.any(Object) } },
      },
      files: new Map([['prompts/draft.md', 'Draft the note.']]),
      deploymentFiles: [{ recipe: 'draft-v1', path: 'prompts/draft.md' }],
    },
  });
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

test.each<[string, string, JsonSchema]>([
  [
    'refuses unknown keys at the root for a schema that drops them',
    'z.object({ brief: z.string() })',
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { brief: { type: 'string' } },
      required: ['brief'],
      additionalProperties: false,
    },
  ],
  [
    'refuses unknown keys at the root for a schema whose example holds a $ref',
    "z.object({ brief: z.string() }).meta({ examples: [{ brief: 'hi', $ref: '#' }] })",
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { brief: { type: 'string' } },
      required: ['brief'],
      examples: [{ brief: 'hi', $ref: '#' }],
      additionalProperties: false,
    },
  ],
  [
    'refuses unknown keys at the root for a schema whose metadata holds a $ref',
    "z.object({ brief: z.string() }).meta({ note: { $ref: '#' } })",
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { brief: { type: 'string' } },
      required: ['brief'],
      note: { $ref: '#' },
      additionalProperties: false,
    },
  ],
  [
    'leaves the root open for a schema that refers to its root under a field named examples',
    '(() => { const part = z.object({ brief: z.string(), get examples() { return z.array(part).optional(); } }); return part; })()',
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        brief: { type: 'string' },
        examples: { type: 'array', items: { $ref: '#' } },
      },
      required: ['brief'],
    },
  ],
  [
    'leaves unknown keys open for a schema that keeps them',
    'z.looseObject({ brief: z.string() })',
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { brief: { type: 'string' } },
      required: ['brief'],
      additionalProperties: {},
    },
  ],
  [
    'leaves the root open for a schema that refers to its root',
    '(() => { const part = z.object({ brief: z.string(), get parts() { return z.array(part).optional(); } }); return part; })()',
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        brief: { type: 'string' },
        parts: { type: 'array', items: { $ref: '#' } },
      },
      required: ['brief'],
    },
  ],
])("it %s in an item type's fields schema", async (_name, noteSchema, expected) => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.js': buildNoteDeployment({ noteSchema }),
    'prompts/draft.md': 'Draft the note.',
  });

  const put = await ctx.versions.put({ commit: '4be1c0de', files });

  invariant(put.ok, 'the put was refused');

  expect(put.value.manifest.itemTypes[0]?.fields).toStrictEqual(expected);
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
    installed: { workers: [], functions: [], processes: [], reporters: [] },
    judges: [],
    acceptsDrafts: false,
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
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [] },
    judges: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        refuseRecipe: (recipe) => `${recipe.worker} writes no ${recipe.step}`,
      },
    ],
    acceptsDrafts: false,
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
    'fields its item type would drop as refused',
    { kind: 'fields', itemType: 'note', value: { brief: 'Say hello', body: 'Hello.' } },
    {
      ok: false,
      failure: ['fields.body: the item type has no field body; pass body beside fields'],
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
    'note',
    { brief: 'Say hello' },
    { ok: true, value: { flow: 'write' } },
  ],
  [
    'fields-refused for fields its schema refuses',
    'note',
    { brief: 3 },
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
    'bug',
    { brief: 'Say hello' },
    { ok: false, failure: { kind: 'threw', message: 'the version has no item type bug' } },
  ],
] as const)('it routes an item to %s', async (_name, type, fields, expected) => {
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
    item: { key: 'note-1', type, title: 'A note', body: '', fields },
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual(expected);
});

test.each([
  [
    'fields-refused when it refuses unknown fields',
    true,
    {
      ok: false,
      failure: {
        kind: 'fields-refused',
        issues: ['fields.body: the item type has no field body; pass body beside fields'],
      },
    },
  ],
  ['its flow when it keeps unknown fields', false, { ok: true, value: { flow: 'write' } }],
] as const)(
  'it routes an item with a field its item type would drop to %s',
  async (_name, refuseUnknownFields, expected) => {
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
      item: {
        key: 'note-1',
        type: 'note',
        title: 'A note',
        body: '',
        fields: { brief: 'Say hello', body: 'Hello.' },
      },
      refuseUnknownFields,
    });

    expect(routed).toStrictEqual(expected);
  },
);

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
