import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { defineDeployment } from '../deployments/define-deployment.ts';
import { defineFlow } from '../flows/define-flow.ts';
import { defineFunction } from '../functions/define-function.ts';
import { fn } from '../functions/fn.ts';
import { defineItemType } from '../item-types/define-item-type.ts';
import { defineLimit } from '../limits/define-limit.ts';
import { definePlugin } from '../plugins/define-plugin.ts';
import { definePool } from '../pools/define-pool.ts';
import { defineProcess } from '../processes/define-process.ts';
import { proc } from '../processes/proc.ts';
import { defineRecipe } from '../recipes/define-recipe.ts';
import { defineSource } from '../sources/define-source.ts';
import { schedule } from '../sources/schedule.ts';
import { defineStep } from '../steps/define-step.ts';
import { extendStep } from '../steps/extend-step.ts';
import type {
  AnyEvent,
  AnyFlow,
  AnyItemType,
  Deployment,
  MessageSchema,
  Plugin,
  SourceTrigger,
} from '../types.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { checkDeployment } from './check-deployment.ts';

interface SourcesDeploymentOptions {
  // the `link-broken` event when left out
  readonly on?: SourceTrigger;
  readonly plugins?: readonly Plugin[];
}

test('it resolves a clean deployment into its maps by name and its contracts', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({ words: z.number() }) },
  });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings: z.object({ maxWords: z.number() }),
  });

  const articleDrafted = {
    kind: 'event',
    name: 'article-drafted',
    payload: z.object({ title: z.string() }),
  } as const satisfies AnyEvent;

  const writing = definePlugin({
    name: 'writing',
    steps: [check],
    functions: [lengthCheck],
    events: [articleDrafted],
    settings: z.object({ tone: z.string() }),
  });

  const checkV1 = defineRecipe(check, {
    name: 'check-v1',
    worker: fn(lengthCheck),
    settings: { maxWords: 200 },
    attempts: 1,
    timeoutMinutes: 5,
  });

  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ text: z.string() }),
    steps: { check },
    recipes: { check: checkV1 },
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const article = defineItemType({
    name: 'article',
    schema: z.object({ text: z.string() }),
    flow: writeFlow,
  });

  const weekly = defineSource({
    name: 'weekly-article',
    on: articleDrafted,
    file: () => [],
  });

  const checks = defineLimit({ name: 'checks', max: 2, counts: { step: check } });
  const all = definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] });

  const deployment = defineDeployment({
    name: 'main',
    plugins: [writing],
    recipes: [checkV1],
    flows: [writeFlow],
    itemTypes: [article],
    sources: [weekly],
    limits: [checks],
    pools: [all],
    settings: { writing: { tone: 'plain' } },
  });

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: ['length-check'],
      processes: [],
      reporters: [],
      events: ['article-drafted'],
    }),
  ).toStrictEqual({
    ok: true,
    value: {
      steps: new Map([['check', check]]),
      recipes: new Map([['check-v1', checkV1]]),
      flows: new Map([['write', writeFlow]]),
      itemTypes: new Map([['article', article]]),
      sources: new Map([['weekly-article', weekly]]),
      limits: [checks],
      pools: [all],
      settings: new Map([['writing', { tone: 'plain' }]]),
      contracts: {
        steps: {
          check: {
            input: {
              $schema: 'https://json-schema.org/draft/2020-12/schema',
              type: 'object',
              properties: { text: { type: 'string' } },
              required: ['text'],
            },
            outcomes: {
              passed: {
                $schema: 'https://json-schema.org/draft/2020-12/schema',
                type: 'object',
                properties: { words: { type: 'number' } },
                required: ['words'],
                additionalProperties: false,
              },
            },
          },
        },
        receives: {
          write: {
            goAhead: {
              $schema: 'https://json-schema.org/draft/2020-12/schema',
              type: 'object',
              properties: { choice: { type: 'string', enum: ['merge', 'stop'] } },
              required: ['choice'],
              additionalProperties: false,
            },
          },
        },
      },
    },
  });
});

test('it returns every fault it finds at once', () => {
  const writer = defineWorker({ name: 'writer', settings: z.object({}) });

  const article: AnyItemType = {
    name: 'article',
    schema: z.object({ type: z.string() }),
    route: () => ({
      name: 'write',
      input: z.object({}),
      steps: {},
      recipes: {},
      run: () => ({ kind: 'end', reason: 'done' }),
    }),
  };

  const draft = defineStep({
    name: 'draft',
    input: z.object({}),
    outcomes: { drafted: z.object({}) },
  });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', workers: [writer] })],
    recipes: [draftV1],
    itemTypes: [article],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'reserved-field', itemType: 'article', field: 'type' },
      { kind: 'unknown-worker', recipe: 'draft-v1', worker: 'writer' },
    ],
  });
});

test('it faults two declarations of one name as a duplicate', () => {
  const first = defineStep({ name: 'check', input: z.object({}), outcomes: {} });
  const second = defineStep({ name: 'check', input: z.object({}), outcomes: {} });

  const deployment: Deployment = {
    name: 'main',
    plugins: [
      definePlugin({ name: 'writing', steps: [first] }),
      definePlugin({ name: 'review', steps: [second] }),
    ],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: false, failure: [{ kind: 'duplicate', of: 'step', name: 'check' }] });
});

test('it faults two plug-ins of one name as a duplicate', () => {
  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing' }), definePlugin({ name: 'writing' })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: false, failure: [{ kind: 'duplicate', of: 'plugin', name: 'writing' }] });
});

test('it takes one declaration that two plug-ins list as one', () => {
  const check = defineStep({ name: 'check', input: z.object({}), outcomes: {} });

  const deployment: Deployment = {
    name: 'main',
    plugins: [
      definePlugin({ name: 'writing', steps: [check] }),
      definePlugin({ name: 'review', steps: [check] }),
    ],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test('it faults a live outcome field that the deployment removes as outcome-narrowed', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({}),
    outcomes: { 'changes-requested': z.object({}) },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {
          check: {
            input: { type: 'object', properties: {} },
            outcomes: {
              'changes-requested': {
                type: 'object',
                properties: { findings: { type: 'array', items: { type: 'string' } } },
                required: ['findings'],
                additionalProperties: false,
              },
            },
          },
        },
        receives: {},
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'outcome-narrowed', step: 'check', outcome: 'changes-requested', path: 'findings' },
    ],
  });
});

test('it faults a live outcome that the deployment removes as outcome-narrowed', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({}),
    outcomes: { passed: z.object({}) },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {
          check: {
            input: { type: 'object', properties: {} },
            outcomes: {
              passed: { type: 'object', properties: {}, additionalProperties: false },
              failed: { type: 'object', properties: {}, additionalProperties: false },
            },
          },
        },
        receives: {},
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'outcome-narrowed', step: 'check', outcome: 'failed', path: '' }],
  });
});

test('it takes a live step that gains an outcome and an optional outcome field', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({}),
    outcomes: {
      passed: z.object({ note: z.string().optional() }),
      skipped: z.object({ reason: z.string() }),
    },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {
          check: {
            input: { type: 'object', properties: {} },
            outcomes: { passed: { type: 'object', properties: {}, additionalProperties: false } },
          },
        },
        receives: {},
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test('it faults a new required field on a live outcome as outcome-field-required', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({}),
    outcomes: { passed: z.object({ words: z.number() }) },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {
          check: {
            input: { type: 'object', properties: {} },
            outcomes: { passed: { type: 'object', properties: {}, additionalProperties: false } },
          },
        },
        receives: {},
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'outcome-field-required', step: 'check', outcome: 'passed', path: 'words' }],
  });
});

test('it takes back the contracts it returned as the live contracts', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({ words: z.number().default(0), note: z.date() }) },
  });

  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']).nullable() }) },
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  const input = {
    deployment,
    live: null,
    workers: [],
    functions: [],
    processes: [],
    reporters: [],
    events: [],
  };

  const first = checkDeployment(input);

  invariant(first.ok);

  expect(checkDeployment({ ...input, live: first.value.contracts })).toStrictEqual(first);
});

test('it faults a message that a live flow receives and the deployment narrows as receives-narrowed', () => {
  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    receives: { goAhead: z.object({ choice: z.enum(['merge']) }) },
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {},
        receives: {
          land: {
            goAhead: {
              type: 'object',
              properties: { choice: { type: 'string', enum: ['merge', 'stop'] } },
              required: ['choice'],
              additionalProperties: false,
            },
          },
        },
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'receives-narrowed', flow: 'land', message: 'goAhead', path: 'choice' }],
  });
});

test('it takes a message that a live flow receives and the deployment widens', () => {
  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    receives: {
      goAhead: z.object({ choice: z.enum(['merge', 'stop', 'wait']), note: z.string().optional() }),
    },
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {},
        receives: {
          land: {
            goAhead: {
              type: 'object',
              properties: { choice: { type: 'string', enum: ['merge', 'stop'] } },
              required: ['choice'],
              additionalProperties: false,
            },
          },
        },
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test('it faults a live flow whose receives the deployment leaves out as receives-narrowed', () => {
  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {},
        receives: {
          land: { goAhead: { type: 'object', properties: {}, additionalProperties: false } },
        },
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'receives-narrowed', flow: 'land', message: 'goAhead', path: '' }],
  });
});

test('it faults an extension that narrows its base inside one schema type as extension-narrowed', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({ words: z.number() }) },
  });

  const strictCheck = extendStep(check, {
    input: () => z.object({ text: z.string().max(100) }),
    outcomes: () => ({ passed: z.object({ words: z.number().max(10) }) }),
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    steps: [strictCheck],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'extension-narrowed', step: 'check', schema: 'input', path: 'text' },
      { kind: 'extension-narrowed', step: 'check', schema: 'outcomes', path: 'passed.words' },
    ],
  });
});

test('it faults an extension that narrows a field behind a recursive reference as extension-narrowed', () => {
  const textTree: z.ZodType = z.object({
    value: z.string(),
    get children() {
      return z.array(textTree);
    },
  });

  const numberTree: z.ZodType = z.object({
    value: z.number(),
    get children() {
      return z.array(numberTree);
    },
  });

  const outline = defineStep({
    name: 'outline',
    input: z.object({}),
    outcomes: { done: z.object({ root: textTree }) },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', steps: [outline] })],
    steps: [{ ...outline, outcomes: { done: z.object({ root: numberTree }) } }],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'extension-narrowed', step: 'outline', schema: 'outcomes', path: 'done.root.value' },
    ],
  });
});

test('it puts an extension that only adds in the place of its base', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const longCheck = extendStep(check, {
    input: (base) => base.extend({ limit: z.number().optional() }),
    outcomes: (base) => ({ ...base, skipped: z.object({ reason: z.string() }) }),
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    steps: [longCheck],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: true,
    value: expect.objectContaining({ steps: new Map([['check', longCheck]]) }),
  });
});

test('it faults an item type field that boxxy reserves as reserved-field', () => {
  const article: AnyItemType = {
    name: 'article',
    schema: z.object({ version: z.string() }),
    route: () => ({
      name: 'write',
      input: z.object({}),
      steps: {},
      recipes: {},
      run: () => ({ kind: 'end', reason: 'done' }),
    }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    itemTypes: [article],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'reserved-field', itemType: 'article', field: 'version' }],
  });
});

test('it takes an item type whose fields boxxy does not reserve', () => {
  const article: AnyItemType = {
    name: 'article',
    schema: z.object({ versionNote: z.string() }),
    route: () => ({
      name: 'write',
      input: z.object({}),
      steps: {},
      recipes: {},
      run: () => ({ kind: 'end', reason: 'done' }),
    }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    itemTypes: [article],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test.each([
  {
    title: 'faults',
    workers: [],
    expected: {
      ok: false,
      failure: [{ kind: 'unknown-worker', recipe: 'draft-v1', worker: 'writer' }],
    },
  },
  { title: 'takes', workers: ['writer'], expected: { ok: true, value: expect.any(Object) } },
])('it $title a recipe by whether the server hosts its worker', (row) => {
  const writer = defineWorker({ name: 'writer', settings: z.object({}) });
  const draft = defineStep({ name: 'draft', input: z.object({}), outcomes: {} });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', workers: [writer] })],
    recipes: [draftV1],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: row.workers,
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual(row.expected);
});

test.each([
  {
    title: 'faults',
    functions: [],
    expected: {
      ok: false,
      failure: [{ kind: 'unknown-function', recipe: 'check-v1', function: 'length-check' }],
    },
  },
  {
    title: 'takes',
    functions: ['length-check'],
    expected: { ok: true, value: expect.any(Object) },
  },
])('it $title a recipe by whether the server runs its function', (row) => {
  const check = defineStep({ name: 'check', input: z.object({}), outcomes: {} });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings: z.object({}),
  });

  const checkV1 = defineRecipe(check, {
    name: 'check-v1',
    worker: fn(lengthCheck),
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', functions: [lengthCheck] })],
    recipes: [checkV1],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: row.functions,
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual(row.expected);
});

test.each([
  {
    title: 'faults',
    processes: [],
    expected: {
      ok: false,
      failure: [{ kind: 'unknown-process', recipe: 'lint-v1', process: 'eslint' }],
    },
  },
  { title: 'takes', processes: ['eslint'], expected: { ok: true, value: expect.any(Object) } },
])('it $title a recipe by whether the server runs its process', (row) => {
  const lint = defineStep({ name: 'lint', input: z.object({}), outcomes: {} });
  const eslint = defineProcess({ name: 'eslint', step: lint, settings: z.object({}) });

  const lintV1 = defineRecipe(lint, {
    name: 'lint-v1',
    worker: proc(eslint),
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'lint', processes: [eslint] })],
    recipes: [lintV1],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: row.processes,
      reporters: [],
      events: [],
    }),
  ).toStrictEqual(row.expected);
});

test.each([
  {
    title: 'faults',
    reporters: [],
    expected: {
      ok: false,
      failure: [{ kind: 'unknown-reporter', flow: 'land', reporter: 'chat' }],
    },
  },
  { title: 'takes', reporters: ['chat'], expected: { ok: true, value: expect.any(Object) } },
])(
  'it $title a flow by whether the server hosts the reporter of its report and its facts',
  (row) => {
    const chat = { name: 'chat', settings: z.object({}) };

    const landFlow = defineFlow({
      name: 'land',
      input: z.object({}),
      steps: {},
      recipes: {},
      reports: { landed: z.object({}) },
      reporters: { landed: { via: chat, settings: {} } },
      facts: { 'item.held': [{ via: chat, settings: {} }] },
      run: () => ({ kind: 'end', reason: 'landed' }),
    });

    const deployment: Deployment = {
      name: 'main',
      plugins: [],
      flows: [landFlow],
      limits: [],
      pools: [],
    };

    expect(
      checkDeployment({
        deployment,
        live: null,
        workers: [],
        functions: [],
        processes: [],
        reporters: row.reporters,
        events: [],
      }),
    ).toStrictEqual(row.expected);
  },
);

test('it faults a fact binding to a reporter the server lacks as unknown-reporter', () => {
  const log = { name: 'log', settings: z.object({}) };

  const landFlow = defineFlow({
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    facts: { 'item.ended': [{ via: log, settings: {} }] },
    run: () => ({ kind: 'end', reason: 'landed' }),
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: ['chat'],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'unknown-reporter', flow: 'land', reporter: 'log' }],
  });
});

test('it faults a report that the flow binds to no reporter as report-unbound', () => {
  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    reports: { landed: z.object({}) },
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'report-unbound', flow: 'land', report: 'landed' }],
  });
});

test('it takes a flow that binds each report to a reporter', () => {
  const chat = { name: 'chat', settings: z.object({}) };

  const landFlow: AnyFlow = {
    name: 'land',
    input: z.object({}),
    steps: {},
    recipes: {},
    reports: { landed: z.object({}) },
    reporters: { landed: { via: chat, settings: {} } },
    run: () => ({ kind: 'end', reason: 'done' }),
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    flows: [landFlow],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: ['chat'],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test('it faults an item type whose constant flow needs a field it types otherwise as route-mismatch', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const article: AnyItemType = {
    name: 'article',
    schema: z.object({ brief: z.number() }),
    flow: writeFlow,
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    itemTypes: [article],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'route-mismatch', itemType: 'article', flow: 'write', path: 'brief' }],
  });
});

test('it takes an item type whose fields hold what its constant flow reads', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string(), words: z.number().default(500) }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const article: AnyItemType = {
    name: 'article',
    schema: z.object({ brief: z.string().max(200), urgent: z.boolean().default(false) }),
    flow: writeFlow,
  };

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    itemTypes: [article],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: true, value: expect.any(Object) });
});

test.each([
  {
    title: 'faults',
    settings: { writing: { tone: 3 } },
    expected: {
      ok: false,
      failure: [
        {
          kind: 'invalid-settings',
          plugin: 'writing',
          issues: [expect.stringMatching(/^tone: /u)],
        },
      ],
    },
  },
  {
    title: 'takes',
    settings: { writing: { tone: 'plain' } },
    expected: { ok: true, value: expect.any(Object) },
  },
])('it $title a plug-in by whether its settings parse', (row) => {
  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', settings: z.object({ tone: z.string() }) })],
    limits: [],
    pools: [],
    settings: row.settings,
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual(row.expected);
});

test.each([
  {
    title: 'an async refinement',
    settings: z.string().refine(() => Promise.resolve(true)),
    issue: /synchronous parse/u,
  },
  {
    title: 'a transform that throws',
    settings: z.string().transform(() => {
      throw new Error('tone unreadable');
    }),
    issue: /^tone unreadable$/u,
  },
])('it faults a plug-in whose settings schema throws on $title as invalid-settings', (row) => {
  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', settings: row.settings })],
    limits: [],
    pools: [],
    settings: { writing: 'plain' },
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'invalid-settings', plugin: 'writing', issues: [expect.stringMatching(row.issue)] },
    ],
  });
});

test('it gives a plug-in named like a built-in object member only the settings the deployment sets', () => {
  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'constructor', settings: z.string().optional() })],
    limits: [],
    pools: [],
    settings: {},
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: true,
    value: expect.objectContaining({ settings: new Map([['constructor', undefined]]) }),
  });
});

test('it faults two steps of one name that only recipes name as a duplicate', () => {
  const writer = defineWorker({ name: 'writer', settings: z.object({}) });
  const draft = defineStep({ name: 'draft', input: z.object({}), outcomes: {} });

  const otherDraft = defineStep({
    name: 'draft',
    input: z.object({ text: z.string() }),
    outcomes: {},
  });

  const recipe = (name: string, step: typeof draft) =>
    defineRecipe(step, { name, worker: writer, settings: {}, attempts: 1, timeoutMinutes: null });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', workers: [writer] })],
    recipes: [recipe('draft-v1', draft), recipe('draft-v2', otherDraft)],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: false, failure: [{ kind: 'duplicate', of: 'step', name: 'draft' }] });
});

test('it returns the faults of a duplicate declaration beside the duplicate', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({}),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [],
    itemTypes: [
      defineItemType({ name: 'article', schema: z.object({}), flow: writeFlow }),
      defineItemType({ name: 'article', schema: z.object({ type: z.string() }), flow: writeFlow }),
    ],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'duplicate', of: 'item-type', name: 'article' },
      { kind: 'reserved-field', itemType: 'article', field: 'type' },
    ],
  });
});

test('it binds a plug-in flow and recipe to the step the deployment extends', () => {
  const writer = defineWorker({ name: 'writer', settings: z.object({}) });
  const draft = defineStep({ name: 'draft', input: z.object({}), outcomes: {} });

  const noteDraft = extendStep(draft, {
    input: (base) => base.extend({ note: z.string().optional() }),
  });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({}),
    steps: { draft },
    recipes: { draft: draftV1 },
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', workers: [writer], flows: [writeFlow] })],
    steps: [noteDraft],
    limits: [],
    pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
  };

  const checked = checkDeployment({
    deployment,
    live: null,
    workers: ['writer'],
    functions: [],
    processes: [],
    reporters: [],
    events: [],
  });

  invariant(checked.ok);

  expect(checked.value.flows.get('write')).toStrictEqual({
    ...writeFlow,
    steps: { draft: noteDraft },
    recipes: { draft: { ...draftV1, step: noteDraft } },
  });
});

test.each([
  {
    title: 'faults',
    takes: 'chore' as const,
    expected: { ok: false, failure: [{ kind: 'no-pool', flow: 'fix', handle: 'build' }] },
  },
  { title: 'takes', takes: 'bug' as const, expected: { ok: true, value: expect.any(Object) } },
])(
  'it $title a flow that only a route reaches by whether a pool takes a routed item type',
  (row) => {
    const builder = defineWorker({ name: 'builder', settings: z.object({}) });
    const build = defineStep({ name: 'build', input: z.object({}), outcomes: {} });

    const buildV1 = defineRecipe(build, {
      name: 'build-v1',
      worker: builder,
      settings: {},
      attempts: 1,
      timeoutMinutes: null,
    });

    const fixFlow = defineFlow({
      name: 'fix',
      input: z.object({}),
      steps: { build },
      recipes: { build: buildV1 },
      run: () => ({ kind: 'end', reason: 'fixed' }),
    });

    const tidyFlow = defineFlow({
      name: 'tidy',
      input: z.object({}),
      steps: {},
      recipes: {},
      run: () => ({ kind: 'end', reason: 'tidied' }),
    });

    const bug = defineItemType({ name: 'bug', schema: z.object({}), route: () => fixFlow });
    const chore = defineItemType({ name: 'chore', schema: z.object({}), flow: tidyFlow });
    const pooled = { bug, chore }[row.takes];

    const deployment: Deployment = {
      name: 'main',
      plugins: [definePlugin({ name: 'build', workers: [builder] })],
      flows: [fixFlow],
      itemTypes: [bug, chore],
      limits: [],
      pools: [
        definePool({ name: 'only', takes: { type: pooled }, order: (run) => [run.wantedAt] }),
      ],
    };

    expect(
      checkDeployment({
        deployment,
        live: null,
        workers: ['builder'],
        functions: [],
        processes: [],
        reporters: [],
        events: [],
      }),
    ).toStrictEqual(row.expected);
  },
);

test('it faults a flow handle that no pool takes for an item type that routes there as no-pool', () => {
  const builder = defineWorker({ name: 'builder', settings: z.object({}) });
  const build = defineStep({ name: 'build', input: z.object({}), outcomes: {} });
  const plan = defineStep({ name: 'plan', input: z.object({}), outcomes: {} });

  const buildV1 = defineRecipe(build, {
    name: 'build-v1',
    worker: builder,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const fixFlow = defineFlow({
    name: 'fix',
    input: z.object({}),
    steps: { build },
    recipes: { build: buildV1 },
    run: () => ({ kind: 'end', reason: 'fixed' }),
  });

  const bug = defineItemType({ name: 'bug', schema: z.object({}), flow: fixFlow });
  const chore = defineItemType({ name: 'chore', schema: z.object({}), flow: fixFlow });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'build', workers: [builder] })],
    itemTypes: [bug, chore],
    limits: [],
    pools: [
      definePool({ name: 'bugs', takes: { type: bug }, order: (run) => [run.wantedAt] }),
      definePool({
        name: 'chores',
        takes: { type: chore, step: plan },
        order: (run) => [run.wantedAt],
      }),
    ],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: ['builder'],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({ ok: false, failure: [{ kind: 'no-pool', flow: 'fix', handle: 'build' }] });
});

test('it takes a flow handle that a pool takes for each item type, and resolves the steps only its flow names', () => {
  const builder = defineWorker({ name: 'builder', settings: z.object({}) });
  const build = defineStep({ name: 'build', input: z.object({}), outcomes: {} });

  const buildV1 = defineRecipe(build, {
    name: 'build-v1',
    worker: builder,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const fixFlow = defineFlow({
    name: 'fix',
    input: z.object({}),
    steps: { build },
    recipes: { build: buildV1 },
    run: () => ({ kind: 'end', reason: 'fixed' }),
  });

  const bug = defineItemType({ name: 'bug', schema: z.object({}), flow: fixFlow });
  const chore = defineItemType({ name: 'chore', schema: z.object({}), flow: fixFlow });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'build', workers: [builder] })],
    itemTypes: [bug, chore],
    limits: [],
    pools: [
      definePool({
        name: 'bugs',
        takes: { type: bug, version: 'draft' },
        order: (run) => [run.wantedAt],
      }),
      definePool({
        name: 'chores',
        takes: { type: chore, step: build },
        order: (run) => [run.wantedAt],
      }),
    ],
  };

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: ['builder'],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: true,
    value: expect.objectContaining({
      steps: new Map([['build', build]]),
      contracts: {
        steps: { build: { input: expect.any(Object), outcomes: {} } },
        receives: { fix: {} },
      },
    }),
  });
});

test('it faults an optional live outcome field that gains a default as outcome-narrowed', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({}),
    outcomes: { passed: z.object({ note: z.string().default('') }) },
  });

  const deployment: Deployment = {
    name: 'main',
    plugins: [definePlugin({ name: 'review', steps: [check] })],
    limits: [],
    pools: [],
  };

  expect(
    checkDeployment({
      deployment,
      live: {
        steps: {
          check: {
            input: { type: 'object', properties: {} },
            outcomes: {
              passed: {
                type: 'object',
                properties: { note: { type: 'string' } },
                additionalProperties: false,
              },
            },
          },
        },
        receives: {},
      },
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'outcome-narrowed', step: 'check', outcome: 'passed', path: 'note' }],
  });
});

function setupTest() {
  const linkBroken = {
    kind: 'event',
    name: 'link-broken',
    payload: z.object({ linkID: z.string() }),
  } as const satisfies AnyEvent;

  const buildSourcesDeployment = (options: SourcesDeploymentOptions) =>
    defineDeployment({
      name: 'main',
      plugins: options.plugins ?? [],
      sources: [defineSource({ name: 'fix-link', on: options.on ?? linkBroken, file: () => [] })],
      limits: [],
      pools: [],
    });

  const merge = z.object({ kind: z.literal('merge'), method: z.enum(['squash', 'rebase']) });
  const stop = z.object({ kind: z.literal('stop'), why: z.string() });
  const wait = z.object({ kind: z.literal('wait') });
  const options = { workers: [], functions: [], processes: [], reporters: [], events: [] };

  // checks the draft message against a live flow that receives the live message
  const checkAgainstLive = (draft: MessageSchema, live: MessageSchema) => {
    const [liveDeployment, draftDeployment] = [live, draft].map((goAhead): Deployment => ({
      name: 'main',
      plugins: [],
      flows: [
        {
          name: 'land',
          input: z.object({}),
          steps: {},
          recipes: {},
          receives: { goAhead },
          run: () => ({ kind: 'end', reason: 'done' }),
        },
      ],
      limits: [],
      pools: [],
    }));

    invariant(liveDeployment !== undefined && draftDeployment !== undefined);

    const liveChecked = checkDeployment({ ...options, deployment: liveDeployment, live: null });

    invariant(liveChecked.ok);

    return checkDeployment({
      ...options,
      deployment: draftDeployment,
      live: liveChecked.value.contracts,
    });
  };

  return { linkBroken, buildSourcesDeployment, merge, stop, wait, checkAgainstLive };
}

test('it faults a source on an event that no hosted plug-in feeds as source-never-fires', () => {
  const ctx = setupTest();
  const deployment = ctx.buildSourcesDeployment({});

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'source-never-fires', source: 'fix-link', event: 'link-broken' }],
  });
});

test('it accepts a source on an event that a hosted plug-in feeds', () => {
  const ctx = setupTest();
  const deployment = ctx.buildSourcesDeployment({});

  const checked = checkDeployment({
    deployment,
    live: null,
    workers: [],
    functions: [],
    processes: [],
    reporters: [],
    events: ['link-broken'],
  });

  expect(checked.ok).toBe(true);
});

test('it faults a source that a plug-in declares on an event that nothing feeds', () => {
  const ctx = setupTest();

  const links = definePlugin({
    name: 'links',
    sources: [defineSource({ name: 'plugin-fix', on: ctx.linkBroken, file: () => [] })],
  });

  const deployment = ctx.buildSourcesDeployment({ plugins: [links] });

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: [],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [
      { kind: 'source-never-fires', source: 'plugin-fix', event: 'link-broken' },
      { kind: 'source-never-fires', source: 'fix-link', event: 'link-broken' },
    ],
  });
});

test('it faults a source on a schedule as source-never-fires with no event', () => {
  const ctx = setupTest();

  const deployment = ctx.buildSourcesDeployment({
    on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
  });

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: ['link-broken'],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'source-never-fires', source: 'fix-link', event: null }],
  });
});

test('it faults two plug-ins that declare one event as a duplicate', () => {
  const ctx = setupTest();
  const sameEvent = { ...ctx.linkBroken };

  const deployment = ctx.buildSourcesDeployment({
    on: ctx.linkBroken,
    plugins: [
      definePlugin({ name: 'links', events: [ctx.linkBroken] }),
      definePlugin({ name: 'mirror', events: [sameEvent] }),
    ],
  });

  expect(
    checkDeployment({
      deployment,
      live: null,
      workers: [],
      functions: [],
      processes: [],
      reporters: [],
      events: ['link-broken'],
    }),
  ).toStrictEqual({
    ok: false,
    failure: [{ kind: 'duplicate', of: 'event', name: 'link-broken' }],
  });
});

test('it takes a flow that declares a message as a discriminated union of objects', () => {
  const ctx = setupTest();
  const union = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);

  expect(ctx.checkAgainstLive(union, union)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it takes a message that a live flow receives as a union when the deployment adds a branch', () => {
  const ctx = setupTest();
  const live = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);
  const draft = z.discriminatedUnion('kind', [ctx.merge, ctx.stop, ctx.wait]);

  expect(ctx.checkAgainstLive(draft, live)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it faults a live union message that the deployment narrows by removing a branch as receives-narrowed', () => {
  const ctx = setupTest();
  const live = z.discriminatedUnion('kind', [ctx.merge, ctx.stop, ctx.wait]);
  const draft = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);
  const checked = ctx.checkAgainstLive(draft, live);

  invariant(!checked.ok);

  expect(checked.failure).toContainEqual(
    expect.objectContaining({ kind: 'receives-narrowed', flow: 'land', message: 'goAhead' }),
  );
});

test('it faults a live union message that the deployment narrows inside a branch as receives-narrowed', () => {
  const ctx = setupTest();
  const live = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);
  const narrowed = z.object({ kind: z.literal('merge'), method: z.enum(['squash']) });
  const draft = z.discriminatedUnion('kind', [narrowed, ctx.stop]);

  expect(ctx.checkAgainstLive(draft, live)).toStrictEqual({
    ok: false,
    failure: [{ kind: 'receives-narrowed', flow: 'land', message: 'goAhead', path: 'method' }],
  });
});

test('it takes a live object message that the deployment turns into a union that holds the object', () => {
  const ctx = setupTest();
  const draft = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);

  expect(ctx.checkAgainstLive(draft, ctx.merge)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it takes a live object message that the deployment splits into one tagged branch for each value of a field', () => {
  const ctx = setupTest();
  const live = z.object({ kind: z.enum(['merge', 'stop']), note: z.string() });
  const merge = z.object({ kind: z.literal('merge'), note: z.string() });
  const stop = z.object({ kind: z.literal('stop'), note: z.string() });
  const draft = z.discriminatedUnion('kind', [merge, stop]);

  expect(ctx.checkAgainstLive(draft, live)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it takes a split into tagged branches when a field every branch shares comes before the tag', () => {
  const ctx = setupTest();
  const live = z.object({ version: z.literal(1), kind: z.enum(['merge', 'stop']) });
  const merge = z.object({ version: z.literal(1), kind: z.literal('merge') });
  const stop = z.object({ version: z.literal(1), kind: z.literal('stop') });
  const draft = z.discriminatedUnion('kind', [merge, stop]);

  expect(ctx.checkAgainstLive(draft, live)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it takes a live object message that the deployment wraps in a union of one branch', () => {
  const ctx = setupTest();

  expect(ctx.checkAgainstLive(z.union([ctx.merge]), ctx.merge)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});

test('it takes a union message that gains a branch whose tag is a union of literals', () => {
  const ctx = setupTest();
  const live = z.discriminatedUnion('kind', [ctx.merge, ctx.stop]);
  const added = z.object({ kind: z.union([z.literal('c'), z.literal('d')]) });
  const draft = z.discriminatedUnion('kind', [ctx.merge, ctx.stop, added]);

  expect(ctx.checkAgainstLive(draft, live)).toStrictEqual({
    ok: true,
    value: expect.any(Object),
  });
});
