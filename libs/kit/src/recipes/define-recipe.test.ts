import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineFunction } from '../functions/define-function.ts';
import { fn } from '../functions/fn.ts';
import { defineProcess } from '../processes/define-process.ts';
import { proc } from '../processes/proc.ts';
import { defineStep } from '../steps/define-step.ts';
import { extendStep } from '../steps/extend-step.ts';
import type { AnyRecipe, Settings } from '../types.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { defineRecipe } from './define-recipe.ts';

test('it returns the recipe with its step, and 10 returns when the recipe sets none', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const reviewer = defineWorker({ name: 'reviewer', settings: z.object({ model: z.string() }) });

  const recipe = defineRecipe(check, {
    name: 'check-v1',
    worker: reviewer,
    settings: { model: 'model-a' },
    attempts: 2,
    again: ['passed'],
    timeoutMinutes: 30,
  });

  expect(recipe).toStrictEqual({
    name: 'check-v1',
    step: check,
    worker: reviewer,
    settings: { model: 'model-a' },
    attempts: 2,
    returnedMax: 10,
    again: ['passed'],
    timeoutMinutes: 30,
  });
});

test('it keeps the returns the recipe sets', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const reviewer = defineWorker({ name: 'reviewer', settings: z.object({}) });

  const recipe = defineRecipe(check, {
    name: 'check-v1',
    worker: reviewer,
    settings: {},
    attempts: 1,
    returnedMax: 3,
    timeoutMinutes: null,
  });

  expect(recipe.returnedMax).toBe(3);
});

test('it types a recipe that names a function of its step by the function handle', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings: z.object({ maxWords: z.number() }),
  });

  const recipe = defineRecipe(check, {
    name: 'check-v1',
    worker: fn(lengthCheck),
    settings: { maxWords: 200 },
    attempts: 1,
    timeoutMinutes: 5,
  });

  expectTypeOf(recipe).toExtend<AnyRecipe>();
  expectTypeOf<Settings<typeof recipe>>().toEqualTypeOf<{ maxWords: number }>();
});

test('it types a recipe that names a process of its step by the process handle', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lint = defineProcess({
    name: 'lint',
    step: check,
    settings: z.object({ fix: z.boolean() }),
  });

  const recipe = defineRecipe(check, {
    name: 'lint-v1',
    worker: proc(lint),
    settings: { fix: false },
    attempts: 1,
    timeoutMinutes: 5,
  });

  expectTypeOf(recipe).toExtend<AnyRecipe>();
  expectTypeOf<Settings<typeof recipe>>().toEqualTypeOf<{ fix: boolean }>();
});

test('it refuses the type of a recipe whose function serves another step', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const draft = defineStep({
    name: 'draft',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const worker = fn(defineFunction({ name: 'length-check', step: check, settings: z.object({}) }));

  type Declaration = Parameters<typeof defineRecipe<typeof draft, typeof worker>>[1];

  expectTypeOf(worker).not.toExtend<Declaration['worker']>();
});

test('it refuses the type of a recipe whose process serves another step', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const draft = defineStep({
    name: 'draft',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const worker = proc(defineProcess({ name: 'lint', step: check, settings: z.object({}) }));

  type Declaration = Parameters<typeof defineRecipe<typeof draft, typeof worker>>[1];

  expectTypeOf(worker).not.toExtend<Declaration['worker']>();
});

test('it types a recipe for an extended step that names a function of the base step', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const extended = extendStep(check, {
    input: (base) => base.extend({ note: z.string().optional() }),
  });

  const lengthCheck = defineFunction({ name: 'length-check', step: check, settings: z.object({}) });

  const recipe = defineRecipe(extended, {
    name: 'check-v2',
    worker: fn(lengthCheck),
    settings: {},
    attempts: 1,
    timeoutMinutes: 5,
  });

  expect(recipe.step).toBe(extended);
});

test("it refuses the type of settings that break the worker's settings schema", () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const reviewer = defineWorker({ name: 'reviewer', settings: z.object({ model: z.string() }) });

  type Declaration = Parameters<typeof defineRecipe<typeof check, typeof reviewer>>[1];

  expectTypeOf({ model: 4 }).not.toExtend<Declaration['settings']>();
});

test("it refuses the type of settings that break the function's settings schema", () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings: z.object({ maxWords: z.number() }),
  });

  const worker = fn(lengthCheck);

  type Declaration = Parameters<typeof defineRecipe<typeof check, typeof worker>>[1];

  expectTypeOf({ maxWords: '200' }).not.toExtend<Declaration['settings']>();
});

test('it refuses the type of an again outcome the step lacks', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const reviewer = defineWorker({ name: 'reviewer', settings: z.object({}) });

  type Declaration = Parameters<typeof defineRecipe<typeof check, typeof reviewer>>[1];

  expectTypeOf<['abandoned']>().not.toExtend<Declaration['again']>();
});
