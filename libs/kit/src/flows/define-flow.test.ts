import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineRecipe } from '../recipes/define-recipe.ts';
import { defineStep } from '../steps/define-step.ts';
import type { FactBindings, Input, Message, NoKeys, Report } from '../types.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { defineFlow } from './define-flow.ts';

test('it returns the flow it is given', () => {
  const declaration = {
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'hold', reason: 'waiting' }) as const,
  };

  expect(defineFlow(declaration)).toBe(declaration);
});

test('it types a flow by its input', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string(), words: z.number().default(500) }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  expectTypeOf<Input<typeof writeFlow>>().toEqualTypeOf<{ brief: string; words: number }>();
});

test('it types a flow by its steps', () => {
  const draft = defineStep({
    name: 'draft',
    input: z.object({ brief: z.string() }),
    outcomes: { drafted: z.object({ text: z.string() }) },
  });

  const writer = defineWorker({ name: 'writer', settings: z.object({}) });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const draftFlow = defineFlow({
    name: 'draft',
    input: z.object({ brief: z.string() }),
    steps: { draft },
    recipes: { draft: draftV1 },
    run: () => ({ kind: 'end', reason: 'drafted' }),
  });

  expectTypeOf<keyof typeof draftFlow.steps>().toEqualTypeOf<'draft'>();
  expectTypeOf(draftFlow.steps.draft).toEqualTypeOf(draft);
});

test('it types a message a flow receives and a report it sends by their schemas', () => {
  const chat = { name: 'chat', settings: z.object({ channel: z.string() }) };

  const landFlow = defineFlow({
    name: 'land',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    reports: { landed: z.object({ url: z.string() }) },
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    reporters: { landed: { via: chat, settings: { channel: 'landed' } } },
    run: () => ({ kind: 'end', reason: 'landed' }),
  });

  expectTypeOf<Message<typeof landFlow, 'goAhead'>>().toEqualTypeOf<{
    choice: 'merge' | 'stop';
  }>();

  expectTypeOf<Report<typeof landFlow, 'landed'>>().toEqualTypeOf<{ url: string }>();
});

test('it refuses the type of a flow that binds a recipe to another step', () => {
  const draft = defineStep({
    name: 'draft',
    input: z.object({ brief: z.string() }),
    outcomes: { drafted: z.object({ text: z.string() }) },
  });

  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const writer = defineWorker({ name: 'writer', settings: z.object({}) });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const checkV1 = defineRecipe(check, {
    name: 'check-v1',
    worker: writer,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  type Declaration = Parameters<typeof defineFlow<z.ZodObject, { draft: typeof draft }, NoKeys>>[0];

  expectTypeOf({ draft: draftV1 }).toExtend<Declaration['recipes']>();
  expectTypeOf({ draft: checkV1 }).not.toExtend<Declaration['recipes']>();
});

test('it refuses the type of a flow that leaves a report with no reporter', () => {
  const chat = { name: 'chat', settings: z.object({ channel: z.string() }) };
  const reports = { landed: z.object({ url: z.string() }) };

  type Declaration = Parameters<typeof defineFlow<z.ZodObject, NoKeys, typeof reports>>[0];

  expectTypeOf({ reporters: { landed: { via: chat, settings: {} } } }).toExtend<
    Pick<Declaration, 'reporters'>
  >();

  expectTypeOf({}).not.toExtend<Pick<Declaration, 'reporters'>>();
});

test('it binds reporters to the held and ended facts of a flow only', () => {
  expectTypeOf<keyof FactBindings>().toEqualTypeOf<'item.held' | 'item.ended'>();
});
