import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineStep } from '../steps/define-step.ts';
import type { Settings } from '../types.ts';
import { defineProcess } from './define-process.ts';
import { proc } from './proc.ts';

test('it builds a worker named proc that cannot continue a run, and names the process', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const settings = z.object({ fix: z.boolean() });
  const lint = defineProcess({ name: 'lint', step: check, settings, effects: 'read' });
  const worker = proc(lint);

  expect(worker).toStrictEqual({
    name: 'proc',
    settings,
    can: { continue: false },
    effects: 'read',
    process: 'lint',
    step: check,
  });
});

test('it gives the worker of a process that leaves out its effects the effects write', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lint = defineProcess({ name: 'lint', step: check, settings: z.object({}) });
  const worker = proc(lint);

  expect(worker.effects).toBe('write');
});

test('it types the worker as proc, unable to continue, with the settings of the process', () => {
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

  const worker = proc(lint);

  expectTypeOf(worker.name).toEqualTypeOf<'proc'>();
  expectTypeOf(worker.can.continue).toEqualTypeOf<false>();
  expectTypeOf<Settings<typeof worker>>().toEqualTypeOf<{ fix: boolean }>();
});
