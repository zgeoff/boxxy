import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { defineFunction } from '../functions/define-function.ts';
import { fn } from '../functions/fn.ts';
import { definePlugin } from '../plugins/define-plugin.ts';
import { defineRecipe } from '../recipes/define-recipe.ts';
import { defineStep } from '../steps/define-step.ts';
import type { Deployment } from '../types.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { checkDeployment } from './check-deployment.ts';
import { collectRecipeRefusals } from './collect-recipe-refusals.ts';

test('it faults a recipe that the plug-in hosting its worker refuses as recipe-refused', () => {
  const agentSession = defineWorker({
    name: 'agent-session',
    settings: z.object({ agent: z.string() }),
  });

  const draft = defineStep({ name: 'draft', input: z.object({}), outcomes: {} });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: agentSession,
    settings: { agent: 'outsider' },
    attempts: 1,
    timeoutMinutes: null,
  });

  const sessions = definePlugin({ name: 'sessions', workers: [agentSession] });

  const deployment: Deployment = {
    name: 'main',
    plugins: [sessions],
    recipes: [draftV1],
    limits: [],
    pools: [],
  };

  const checked = checkDeployment({
    deployment,
    live: null,
    workers: ['agent-session'],
    functions: [],
    processes: [],
    reporters: [],
  });

  invariant(checked.ok);

  const asked: unknown[] = [];

  const refusals = collectRecipeRefusals(checked.value, [
    {
      plugin: sessions,
      refuseRecipe: (recipe) => {
        asked.push(recipe);

        return 'agent outsider is out of scope';
      },
    },
  ]);

  expect({ refusals, asked }).toStrictEqual({
    refusals: [
      { kind: 'recipe-refused', recipe: 'draft-v1', reason: 'agent outsider is out of scope' },
    ],
    asked: [{ step: 'draft', worker: 'agent-session', settings: { agent: 'outsider' } }],
  });
});

test('it asks the plug-in that hosts a recipe function and takes what it takes', () => {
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

  const review = definePlugin({ name: 'review', functions: [lengthCheck] });
  const other = definePlugin({ name: 'other' });

  const deployment: Deployment = {
    name: 'main',
    plugins: [review, other],
    recipes: [checkV1],
    limits: [],
    pools: [],
  };

  const checked = checkDeployment({
    deployment,
    live: null,
    workers: [],
    functions: ['length-check'],
    processes: [],
    reporters: [],
  });

  invariant(checked.ok);

  const asked: string[] = [];

  const refusals = collectRecipeRefusals(checked.value, [
    {
      plugin: other,
      refuseRecipe: () => {
        asked.push('other');

        return 'not mine';
      },
    },
    {
      plugin: review,
      refuseRecipe: () => {
        asked.push('review');

        return null;
      },
    },
  ]);

  expect({ refusals, asked }).toStrictEqual({ refusals: [], asked: ['review'] });
});
