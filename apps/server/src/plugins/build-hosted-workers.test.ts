import { expect, test } from 'bun:test';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { defineFunction, definePlugin, defineStep, defineWorker } from '@boxxy/kit';
import { hostFunction } from '@boxxy/kit/server';
import { z } from 'zod';
import type { ServerPlugin } from '../types.ts';
import { buildHostedWorkers } from './build-hosted-workers.ts';

function setupTest() {
  const agent = createScriptedWorker({ starts: [], readings: [] });
  const functionWorker = createScriptedWorker({ starts: [], readings: [] });

  const step = defineStep({
    name: 'merge',
    input: z.object({}),
    outcomes: { merged: z.object({}) },
  });

  const merge = defineFunction({ name: 'merge', step, settings: z.object({}) });

  const plugins: ServerPlugin[] = [
    {
      plugin: definePlugin({
        name: 'agents',
        workers: [defineWorker({ name: 'agent', settings: z.object({}) })],
      }),
      hosts: { agent },
      functions: {},
    },
    {
      plugin: definePlugin({ name: 'github', steps: [step], functions: [merge] }),
      hosts: {},
      functions: {
        merge: hostFunction(merge, () => Promise.resolve({ outcome: 'merged', value: {} })),
      },
    },
  ];

  return { agent, functionWorker, workers: buildHostedWorkers(plugins, functionWorker) };
}

test('it finds a worker with the plug-in that hosts it', () => {
  const ctx = setupTest();

  expect(ctx.workers.findWorker('agent', null)).toStrictEqual({
    port: ctx.agent,
    plugin: 'agents',
  });
});

test('it finds the fn worker with the plug-in that hosts the function the recipe runs', () => {
  const ctx = setupTest();

  expect(ctx.workers.findWorker('fn', 'merge')).toStrictEqual({
    port: ctx.functionWorker,
    plugin: 'github',
  });
});

test.each([
  ['a worker', 'shell', null],
  ['a function', 'fn', 'deploy'],
])('it finds nothing for %s no plug-in hosts', (_what, worker, runs) => {
  const ctx = setupTest();

  expect(ctx.workers.findWorker(worker, runs)).toBeNull();
});

test('it finds an ordinary worker a plug-in names fn when the recipe runs no function', () => {
  const ctx = setupTest();
  const shell = createScriptedWorker({ starts: [], readings: [] });
  const worker = defineWorker({ name: 'fn', settings: z.object({}) });

  const workers = buildHostedWorkers(
    [
      {
        plugin: definePlugin({ name: 'shells', workers: [worker] }),
        hosts: { fn: shell },
        functions: {},
      },
    ],
    ctx.functionWorker,
  );

  expect(workers.findWorker('fn', null)).toStrictEqual({ port: shell, plugin: 'shells' });
});
