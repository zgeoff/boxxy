import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import type { Outcome } from '../types.ts';
import { defineStep } from './define-step.ts';
import { extendStep } from './extend-step.ts';

test('it adds an optional input field under the base step name', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const extended = extendStep(check, {
    input: (base) => base.extend({ audience: z.string().optional() }),
  });

  expect({
    name: extended.name,
    input: extended.input.parse({ text: 'a draft', audience: 'engineers' }),
  }).toStrictEqual({ name: 'check', input: { text: 'a draft', audience: 'engineers' } });
});

test('it adds an outcome and an optional outcome field, and keeps the base outcomes', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: {
      passed: z.object({}),
      'changes-requested': z.object({ findings: z.string().array() }),
    },
  });

  const extended = extendStep(check, {
    outcomes: (base) => ({
      ...base,
      passed: base.passed.extend({ note: z.string().optional() }),
      skipped: z.object({ reason: z.string() }),
    }),
  });

  expectTypeOf<Outcome<typeof extended>>().toEqualTypeOf<
    | { readonly outcome: 'passed'; readonly value: { note?: string | undefined } }
    | { readonly outcome: 'changes-requested'; readonly value: { findings: string[] } }
    | { readonly outcome: 'skipped'; readonly value: { reason: string } }
  >();

  expect(Object.keys(extended.outcomes)).toStrictEqual(['passed', 'changes-requested', 'skipped']);
});

test('it keeps the input and the outcomes of the base step when the extension leaves them out', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const extended = extendStep(check, {});

  expect(extended).toStrictEqual(check);
});

test('it refuses the type of an extension that adds a required input field', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const input = check.input.extend({ audience: z.string() });

  type Rest = Parameters<typeof extendStep<typeof check, typeof input, typeof check.outcomes>>[2];

  expectTypeOf<Rest>().toEqualTypeOf<never>();
});

test('it refuses the type of an extension that changes the type of an input field', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const input = z.object({ text: z.number() });

  type Rest = Parameters<typeof extendStep<typeof check, typeof input, typeof check.outcomes>>[2];

  expectTypeOf<Rest>().toEqualTypeOf<never>();
});

test('it refuses the type of an extension that removes an input field', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string(), audience: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const input = check.input.omit({ audience: true });

  type Rest = Parameters<typeof extendStep<typeof check, typeof input, typeof check.outcomes>>[2];

  expectTypeOf<Rest>().toEqualTypeOf<never>();
});

test('it refuses the type of an extension that removes an outcome', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}), failed: z.object({}) },
  });

  const outcomes = { passed: check.outcomes.passed };

  type Rest = Parameters<typeof extendStep<typeof check, typeof check.input, typeof outcomes>>[2];

  expectTypeOf<Rest>().toEqualTypeOf<never>();
});

test('it refuses the type of an extension that adds a required outcome field', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const outcomes = { passed: check.outcomes.passed.extend({ note: z.string() }) };

  type Rest = Parameters<typeof extendStep<typeof check, typeof check.input, typeof outcomes>>[2];

  expectTypeOf<Rest>().toEqualTypeOf<never>();
});

test('it asks for no third argument when an extension only adds', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const input = check.input.extend({ audience: z.string().optional() });
  const outcomes = { ...check.outcomes, skipped: z.object({ reason: z.string() }) };

  type Rest = Parameters<typeof extendStep<typeof check, typeof input, typeof outcomes>>;

  expectTypeOf<Rest['length']>().toEqualTypeOf<2>();
});
