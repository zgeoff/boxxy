import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineFunction } from '../functions/define-function.ts';
import { definePlugin } from '../plugins/define-plugin.ts';
import { defineProcess } from '../processes/define-process.ts';
import { defineStep } from '../steps/define-step.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { collectRecipeRefusals } from './collect-recipe-refusals.ts';

test('it faults a recipe that the plug-in hosting its worker refuses as recipe-refused', () => {
  const agentSession = defineWorker({
    name: 'agent-session',
    settings: z.object({ agent: z.string() }),
  });

  const sessions = definePlugin({ name: 'sessions', workers: [agentSession] });
  const asked: unknown[] = [];

  const refusals = collectRecipeRefusals(
    [
      {
        name: 'draft-v1',
        step: 'draft',
        worker: 'agent-session',
        runs: null,
        settings: { agent: 'outsider' },
      },
    ],
    [
      {
        plugin: sessions,
        refuseRecipe: (recipe) => {
          asked.push(recipe);

          return 'agent outsider is out of scope';
        },
      },
    ],
  );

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

  const review = definePlugin({ name: 'review', functions: [lengthCheck] });
  const other = definePlugin({ name: 'other' });
  const asked: string[] = [];

  const refusals = collectRecipeRefusals(
    [{ name: 'check-v1', step: 'check', worker: 'fn', runs: 'length-check', settings: {} }],
    [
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
    ],
  );

  expect({ refusals, asked }).toStrictEqual({ refusals: [], asked: ['review'] });
});

test('it asks the plug-in that hosts a recipe process', () => {
  const check = defineStep({ name: 'check', input: z.object({}), outcomes: {} });
  const lint = defineProcess({ name: 'lint', step: check, settings: z.object({}) });
  const linting = definePlugin({ name: 'linting', processes: [lint] });

  const refusals = collectRecipeRefusals(
    [{ name: 'lint-v1', step: 'check', worker: 'proc', runs: 'lint', settings: {} }],
    [{ plugin: linting, refuseRecipe: () => 'lint runs on no try' }],
  );

  expect(refusals).toStrictEqual([
    { kind: 'recipe-refused', recipe: 'lint-v1', reason: 'lint runs on no try' },
  ]);
});

test('it asks the plug-in that hosts an ordinary worker named fn, which runs no function', () => {
  const quickWorker = defineWorker({ name: 'fn', settings: z.object({}) });
  const quick = definePlugin({ name: 'quick', workers: [quickWorker] });

  const refusals = collectRecipeRefusals(
    [{ name: 'tidy-v1', step: 'tidy', worker: 'fn', runs: null, settings: {} }],
    [{ plugin: quick, refuseRecipe: () => 'tidy runs on no try' }],
  );

  expect(refusals).toStrictEqual([
    { kind: 'recipe-refused', recipe: 'tidy-v1', reason: 'tidy runs on no try' },
  ]);
});
