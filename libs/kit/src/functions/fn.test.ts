import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineStep } from '../steps/define-step.ts';
import type { Settings } from '../types.ts';
import { defineFunction } from './define-function.ts';
import { fn } from './fn.ts';

test('it builds a worker named fn that cannot continue a run, and names the function', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const settings = z.object({ maxWords: z.number() });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings,
    effects: 'read',
  });

  const worker = fn(lengthCheck);

  expect(worker).toStrictEqual({
    name: 'fn',
    settings,
    can: { continue: false },
    effects: 'read',
    function: 'length-check',
    step: check,
  });
});

test('it gives the worker of a function that leaves out its effects the effects write', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lengthCheck = defineFunction({ name: 'length-check', step: check, settings: z.object({}) });
  const worker = fn(lengthCheck);

  expect(worker.effects).toBe('write');
});

test('it types the worker as fn, unable to continue, with the settings of the function', () => {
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

  expectTypeOf(worker.name).toEqualTypeOf<'fn'>();
  expectTypeOf(worker.can.continue).toEqualTypeOf<false>();
  expectTypeOf<Settings<typeof worker>>().toEqualTypeOf<{ maxWords: number }>();
});
