import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineStep } from '../steps/define-step.ts';
import type { Input, Outcome, Settings } from '../types.ts';
import { defineFunction } from './define-function.ts';

test('it returns the function declaration it is given', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const declaration = { name: 'length-check', step: check, settings: z.object({}) };

  expect(defineFunction(declaration)).toBe(declaration);
});

test("it types a function's input, outcome and settings from its step and its settings schema", () => {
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

  expectTypeOf<Input<typeof lengthCheck>>().toEqualTypeOf<{ text: string }>();

  expectTypeOf<Outcome<typeof lengthCheck>>().toEqualTypeOf<{
    readonly outcome: 'passed';
    readonly value: Record<string, never>;
  }>();

  expectTypeOf<Settings<typeof lengthCheck>>().toEqualTypeOf<{ maxWords: number }>();
});
