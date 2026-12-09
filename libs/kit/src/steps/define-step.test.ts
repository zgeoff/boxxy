import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import type { Input, Outcome } from '../types.ts';
import { defineStep } from './define-step.ts';

test('it returns the step it is given', () => {
  const step = {
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  };

  expect(defineStep(step)).toBe(step);
});

test("it types a step's outcome as the union of each outcome's name with its value", () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: {
      passed: z.object({}),
      'changes-requested': z.object({ findings: z.string().array() }),
    },
  });

  expectTypeOf<Outcome<typeof check>>().toEqualTypeOf<
    | { readonly outcome: 'passed'; readonly value: Record<string, never> }
    | { readonly outcome: 'changes-requested'; readonly value: { findings: string[] } }
  >();
});

test("it types a step's input as its input schema parses it", () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string(), words: z.number().default(0) }),
    outcomes: { passed: z.object({}) },
  });

  expectTypeOf<Input<typeof check>>().toEqualTypeOf<{ text: string; words: number }>();
});

test("it refuses the type of an example that breaks its outcome's schema", () => {
  type Declaration = Parameters<
    typeof defineStep<
      'check',
      z.ZodObject<{ text: z.ZodString }>,
      { passed: z.ZodObject<{ score: z.ZodNumber }> }
    >
  >[0];

  expectTypeOf<{ passed: { score: 'high' } }>().not.toExtend<Declaration['examples']>();
});
