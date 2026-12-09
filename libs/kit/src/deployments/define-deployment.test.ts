import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineFlow } from '../flows/define-flow.ts';
import { defineItemType } from '../item-types/define-item-type.ts';
import { definePlugin } from '../plugins/define-plugin.ts';
import { definePool } from '../pools/define-pool.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { defineDeployment } from './define-deployment.ts';

test('it returns the deployment it is given', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const article = defineItemType({
    name: 'article',
    schema: z.object({ brief: z.string() }),
    flow: writeFlow,
  });

  const declaration = {
    name: 'main',
    plugins: [definePlugin({ name: 'writing', settings: z.object({ tone: z.string() }) })],
    flows: [writeFlow],
    itemTypes: [article],
    limits: [],
    pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
    settings: { writing: { tone: 'plain' } },
  };

  expect(defineDeployment(declaration)).toBe(declaration);
});

test('it refuses the type of a deployment that declares its own workers', () => {
  const agentSession = defineWorker({ name: 'agent-session', settings: z.object({}) });
  const declaration = { name: 'main', plugins: [], limits: [], pools: [] };
  const withWorkers = { ...declaration, workers: [agentSession] };

  expectTypeOf(declaration).toExtend<Parameters<typeof defineDeployment<typeof declaration>>[0]>();

  expectTypeOf(withWorkers).not.toExtend<
    Parameters<typeof defineDeployment<typeof withWorkers>>[0]
  >();
});
